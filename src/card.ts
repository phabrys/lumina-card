// Élément <lumina-card> : cycle de vie et gestes. Quoi montrer est décidé dans
// view.ts, le HTML est produit par render.ts et render-settings.ts ; ce fichier
// garde l'état de la carte et transmet les gestes à Home Assistant.

import { BaseElement } from "./dom.js";
import { translator, type Translate } from "./i18n.js";
import { levelCalls } from "./actions.js";
import { controlsOf, validateConfig, type CardConfig } from "./config.js";
import { focusSelector, restoreFocus } from "./focus.js";
import { isClimateOn, languageOf, numberRange, type Hass, type HassEntity } from "./hass.js";
import { renderSettings } from "./render-settings.js";
import { renderMain, shownNotes, type RenderContext } from "./render.js";
import { deviceOf, resolveRoom, roomStateEntities, type RoomStateAttributes } from "./room.js";
import { settingTabs, type SettingTab } from "./settings.js";
import { nextValue, sliderKeyValue, snap } from "./steps.js";
import { KeyedTimers } from "./timers.js";
import type { Pane, Pending, RoomView } from "./view-types.js";
import { buildView, PAUSED_NOTE, tickKey } from "./view.js";
import { STYLES } from "./styles.js";

/** Pause après un appui sur − / + avant d'envoyer la valeur : les appuis rapides sont regroupés. */
const SEND_DELAY_MS = 700;
/** Temps laissé à Home Assistant pour renvoyer l'état d'un réglage envoyé. */
const NUMBER_ECHO_MS = 1500;
/** Durée d'affichage de la valeur choisie (curseur, consigne), le temps que l'état suive. */
const PENDING_HOLD_MS = 2500;
/** Durée du message qui permet d'annuler une mise en pause. */
const UNDO_NOTICE_MS = 8000;
/** Rafraîchissement des comptes à rebours. */
const TICK_MS = 1000;

/** Onglets des réglages : position de l'onglet atteint par chaque touche. */
const TAB_KEYS: Partial<Record<string, (index: number, count: number) => number>> = {
  ArrowRight: (index, count) => (index + 1) % count,
  ArrowLeft: (index, count) => (index - 1 + count) % count,
  Home: () => 0,
  End: (_, count) => count - 1,
};

export class LuminaCard extends BaseElement {
  private _config?: CardConfig;
  private _hass?: Hass;
  private _view?: RoomView;
  private _signature: unknown[] = [];
  private _settingsOpen = false;
  /** Toutes les notes affichées, au lieu des deux premières. */
  private _notesOpen = false;
  private _tab: SettingTab["id"] | undefined;
  private _pending: Pending = {};
  private _numbers = new Map<string, number>();
  /** Envois différés et valeurs affichées en attendant la réponse. */
  private _timers = new KeyedTimers();
  private _tick?: number;
  /** Ce qui est affiché, hors textes des comptes à rebours (voir tickKey). */
  private _drawnKey?: string;
  private _dragging?: { kind: "lights" | "fans"; slider: HTMLElement };
  /** Redessin retenu pendant la saisie d'une heure, à faire une fois le champ quitté. */
  private _stale = false;
  private _root: ShadowRoot;

  constructor() {
    super();
    this._root = this.attachShadow({ mode: "open" });
    // Posés une fois : un redessin ne remplace que <ha-card> (voir _draw)
    this._root.innerHTML = `<style>${STYLES}</style>`;
    this._root.addEventListener("click", (event) => this._onClick(event));
    this._root.addEventListener("focusout", (event) => this._onFocusOut(event));
    this._root.addEventListener("pointerdown", (event) => this._onPointerDown(event as PointerEvent));
    this._root.addEventListener("keydown", (event) => this._onKeyDown(event as KeyboardEvent));
  }

  // --- API des cartes Lovelace --------------------------------------------

  static getConfigElement(): HTMLElement {
    return document.createElement("lumina-card-editor");
  }

  static getStubConfig(hass: Hass): CardConfig {
    const entry = Object.values(hass.entities ?? {}).find(
      (e) => e.platform === "lumina" && e.translation_key === "room_state" && e.device_id,
    );
    return { type: "custom:lumina-card", device: entry?.device_id ?? undefined };
  }

  setConfig(config: CardConfig): void {
    this._config = validateConfig(config);
    this._signature = [];
    this._render(true);
  }

  set hass(hass: Hass) {
    this._hass = hass;
    this._render();
  }

  get hass(): Hass | undefined {
    return this._hass;
  }

  getCardSize(): number {
    if (this._settingsOpen) return 8;
    const controls = this._config ? controlsOf(this._config) : "full";
    return controls === "compact" ? 2 : controls === "status" ? 3 : 4;
  }

  getGridOptions() {
    return { columns: 12, min_columns: 6, rows: "auto" };
  }

  connectedCallback(): void {
    this._render(true);
  }

  /**
   * Seul le compte à rebours s'arrête : un réglage, une consigne ou un curseur
   * touchés juste avant de quitter le tableau de bord partent quand même, après
   * leur pause habituelle. Les redessins qui suivent sont ignorés (_render).
   * Un glisser que le doigt n'a pas terminé est abandonné : son lâcher
   * n'arrivera plus, et la carte attendrait sans fin pour se redessiner.
   */
  disconnectedCallback(): void {
    this._stopTick();
    if (this._dragging) {
      delete this._pending[this._dragging.kind];
      this._dragging = undefined;
    }
  }

  // --- Rendu ----------------------------------------------------------------

  /** Langue de Home Assistant (français tant que hass n'est pas connu). */
  private get _language(): string {
    return this._hass ? languageOf(this._hass) : "fr";
  }

  /** Textes de la carte dans la langue de Home Assistant. */
  private get _t(): Translate {
    return translator(this._language);
  }

  private _state(entityId: string): HassEntity | undefined {
    return this._hass?.states[entityId];
  }

  /** Redessine même si aucun état n'a changé (valeur en attente affichée ou retirée). */
  private _forceRender(): void {
    this._signature = [];
    this._render();
  }

  /**
   * États dont dépend l'affichage : on ne recalcule et ne redessine que s'ils
   * changent. Calculée sans buildView : Home Assistant renvoie hass à chaque
   * changement d'état de la maison, le plus souvent hors de la pièce.
   */
  private _computeSignature(hass: Hass, config: CardConfig): unknown[] {
    const room = resolveRoom(hass, deviceOf(hass, config));
    const roomState = room.room_state ? hass.states[room.room_state] : undefined;
    const a: RoomStateAttributes = roomState?.attributes ?? {};
    const ids = new Set<string>([...Object.values(room).filter((e): e is string => !!e), ...roomStateEntities(a)]);
    // Sans capteur de luminosité, l'aide des lumières suit le soleil : seul son
    // état compte, ses attributs (élévation…) changent toutes les quelques minutes.
    const sun = a.illuminance_sensor ? undefined : hass.states["sun.sun"]?.state;
    // Registres : nom de la zone ou de l'appareil. Home Assistant ne les remplace
    // qu'à un changement de registre, pas à chaque changement d'état.
    const registries = [hass.entities, hass.devices, hass.areas];
    return [languageOf(hass), sun, ...registries, ...[...ids].sort().map((id) => hass.states[id])];
  }

  private _render(force = false): void {
    if (!this._config || !this._hass || !this.isConnected) return;
    if (this._dragging) return; // ne pas casser un glisser en cours
    const signature = this._computeSignature(this._hass, this._config);
    const changed =
      force ||
      !this._view ||
      signature.length !== this._signature.length ||
      signature.some((value, index) => value !== this._signature[index]);
    if (!changed) return;
    this._signature = signature;
    this._view = buildView(this._hass, this._config, new Date(), this._pending);
    // Un changement d'état ne redessine pas un champ en cours de saisie : la
    // carte le sera une fois le champ quitté (voir _onFocusOut)
    if (this._editedInput()) {
      this._stale = true;
      return;
    }
    this._draw();
  }

  /** Champ de réglage en cours de saisie (heure), s'il y en a un. */
  private _editedInput(): HTMLInputElement | undefined {
    const focused = this._root.activeElement as HTMLInputElement | null;
    return focused?.matches?.("input") ? focused : undefined;
  }

  private _renderContext(): RenderContext {
    return {
      config: this._config!,
      language: this._language,
      t: this._t,
      notesOpen: this._notesOpen,
      pending: this._pending,
      numbers: this._numbers,
      state: (entityId) => this._state(entityId),
    };
  }

  private _draw(): void {
    const view = this._view!;
    const t = this._t;
    const tabs = settingTabs(view.entities, t);
    const hasSettings = tabs.length > 0 && !this._config!.hide_settings;
    const ctx = this._renderContext();
    let body: string;
    if (this._settingsOpen && hasSettings && view.status === "ok") {
      const current = tabs.find((tab) => tab.id === this._tab) ?? tabs[0];
      this._tab = current.id;
      body = renderSettings(ctx, view, tabs, current);
    } else body = renderMain(ctx, view, hasSettings);

    // Geste pendant une saisie : Safari ne donne pas le focus au bouton touché,
    // le champ est encore actif. L'heure tapée part avant qu'il soit remplacé.
    const edited = this._editedInput();
    if (edited) this._sendTime(edited);
    this._stale = false;

    const focused = this._root.activeElement as HTMLElement | null;
    const selector = focusSelector(focused);
    const content = document.createElement("template");
    content.innerHTML = `<ha-card>${body}</ha-card>`;
    this._root.querySelector("ha-card")?.remove();
    this._root.append(content.content);
    if (selector) restoreFocus(this._root, selector, focused!.dataset.action);
    this._drawnKey = this._settingsOpen ? undefined : tickKey(view);
    if (view.ticking) this._startTick();
    else this._stopTick();
  }

  // --- Comptes à rebours ------------------------------------------------------

  private _startTick(): void {
    if (this._tick !== undefined) return;
    this._tick = window.setInterval(() => {
      if (!this._hass || !this._config) return;
      this._view = buildView(this._hass, this._config, new Date(), this._pending);
      // Les réglages n'affichent aucun compte à rebours
      if (this._dragging || this._settingsOpen) return;
      if (!this._patch(this._view)) this._draw();
    }, TICK_MS);
  }

  /**
   * Met à jour les comptes à rebours sans redessiner la carte : l'hélice ne
   * repart pas de zéro et le focus reste en place. Faux s'il faut redessiner.
   */
  private _patch(view: RoomView): boolean {
    if (this._drawnKey === undefined || tickKey(view) !== this._drawnKey) return false;
    const text = this._root.querySelector(".now-text");
    const notes = this._root.querySelectorAll(".notes .note-text");
    const shown = shownNotes(view, this._notesOpen);
    if (!text || notes.length !== shown.length) return false;
    if (text.textContent !== view.now.text) text.textContent = view.now.text;
    shown.forEach((note, index) => {
      if (notes[index].textContent !== note) notes[index].textContent = note;
    });
    return true;
  }

  private _stopTick(): void {
    if (this._tick !== undefined) {
      window.clearInterval(this._tick);
      this._tick = undefined;
    }
  }

  // --- Gestes -----------------------------------------------------------------

  /** Appelle un service ; vrai s'il a réussi, sinon l'erreur est affichée. */
  private async _call(domain: string, service: string, data: Record<string, unknown>): Promise<boolean> {
    if (!this._hass) return false;
    try {
      await this._hass.callService(domain, service, data);
      return true;
    } catch (err) {
      const t = this._t;
      const message = err instanceof Error ? err.message : String((err as { message?: string })?.message ?? err);
      this._notify(t("error", { e: message }));
      return false;
    }
  }

  /** Message en bas de l'écran de Home Assistant, avec un bouton facultatif. */
  private _notify(message: string, action?: { text: string; action: () => void }): void {
    this.dispatchEvent(
      new CustomEvent("hass-notification", {
        detail: action ? { message, action, duration: UNDO_NOTICE_MS } : { message },
        bubbles: true,
        composed: true,
      }),
    );
  }

  /**
   * Met l'automatisme d'un groupe en pause. Son panneau disparaît aussitôt :
   * un message permet d'annuler une pastille touchée par erreur.
   */
  private async _pause(pane: Pane): Promise<void> {
    const entityId = pane.autoEntity!;
    if (!(await this._call("switch", "turn_off", { entity_id: entityId }))) return;
    const t = this._t;
    this._notify(t(PAUSED_NOTE[pane.kind]), {
      text: t("undo"),
      action: () => void this._call("switch", "turn_on", { entity_id: entityId }),
    });
  }

  private _moreInfo(entityId: string): void {
    this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId }, bubbles: true, composed: true }));
  }

  private _pane(kind: string | undefined): Pane | undefined {
    return this._view?.panes.find((pane) => pane.kind === kind);
  }

  private _onClick(event: Event): void {
    const target = (event.target as HTMLElement).closest<HTMLElement>("[data-action]");
    if (!target || (target as HTMLButtonElement).disabled || !this._view) return;
    const { action, kind, entity } = target.dataset;
    const room = this._view.entities;

    switch (action) {
      case "settings":
        this._settingsOpen = true;
        this._draw();
        break;
      case "close":
        this._settingsOpen = false;
        this._numbers.clear();
        this._draw();
        break;
      case "notes":
        this._notesOpen = !this._notesOpen;
        this._draw();
        break;
      case "tab":
        this._tab = target.dataset.tab as SettingTab["id"];
        this._draw();
        break;
      case "more-info":
        if (entity) this._moreInfo(entity);
        break;
      case "period":
        if (room.forced_night) {
          void this._call("switch", this._view.forcedNight ? "turn_off" : "turn_on", { entity_id: room.forced_night });
        }
        break;
      case "resume":
        if (room.resume) void this._call("button", "press", { entity_id: room.resume });
        break;
      case "sleep":
      case "wake":
        if (room.sleeping) {
          const asleep = this._state(room.sleeping)?.state === "on";
          void this._call("switch", action === "wake" || asleep ? "turn_off" : "turn_on", { entity_id: room.sleeping });
        }
        break;
      case "enable": {
        // À côté d'une note de pause : ce groupe seul
        if (entity) {
          void this._call("switch", "turn_on", { entity_id: entity });
          break;
        }
        const ids = [room.auto_lights, room.auto_fans, room.auto_climate].filter(
          (id): id is string => !!id && this._state(id)?.state === "off",
        );
        if (ids.length) void this._call("switch", "turn_on", { entity_id: ids });
        break;
      }
      case "auto": {
        const pane = this._pane(kind);
        if (!pane?.autoEntity) break;
        if (pane.auto === "manual" && room.resume) void this._call("button", "press", { entity_id: room.resume });
        else if (pane.auto === "paused") void this._call("switch", "turn_on", { entity_id: pane.autoEntity });
        else void this._pause(pane);
        break;
      }
      case "toggle": {
        const pane = this._pane(kind);
        if (!pane) break;
        void this._call("homeassistant", pane.on ? "turn_off" : "turn_on", { entity_id: pane.entities });
        break;
      }
      case "switch":
        if (entity) void this._call("switch", "toggle", { entity_id: entity });
        break;
      case "select":
        if (entity) void this._call("select", "select_option", { entity_id: entity, option: target.dataset.option });
        break;
      case "step":
        if (entity) this._step(entity, Number(target.dataset.dir));
        break;
      case "setpoint":
        this._setpoint(Number(target.dataset.dir));
        break;
    }
  }

  /**
   * Heure envoyée en quittant le champ ou sur Entrée, pas sur « change » :
   * Chrome le déclenche à chaque chiffre (« 2 » de 23:30 → 02:00).
   */
  private _sendTime(input: HTMLInputElement): void {
    const entity = input.dataset.entity;
    if (input.dataset.action !== "time" || !entity || !input.value) return;
    // Déjà envoyée (Entrée puis sortie du champ), ou inchangée
    if (input.value === input.dataset.sent || input.value === this._state(entity)?.state.slice(0, 5)) return;
    input.dataset.sent = input.value;
    void this._call("time", "set_value", { entity_id: entity, time: `${input.value}:00` });
  }

  private _onFocusOut(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.dataset?.action !== "time") return;
    this._sendTime(input);
    // Redessin au prochain état reçu, pas tout de suite : le clic qui fait
    // quitter le champ viserait un bouton déjà remplacé
    if (this._stale) {
      this._stale = false;
      this._signature = [];
    }
  }

  /** Réglage numérique : valeur affichée tout de suite, envoyée après une pause. */
  private _step(entityId: string, direction: number): void {
    const state = this._state(entityId);
    if (!state) return;
    const current = this._numbers.get(entityId) ?? Number(state.state);
    const next = nextValue(current, direction, numberRange(state), state.attributes.unit_of_measurement);
    this._numbers.set(entityId, next);
    this._draw();
    this._timers.start(`number:${entityId}`, SEND_DELAY_MS, () => void this._sendNumber(entityId));
  }

  private async _sendNumber(entityId: string): Promise<void> {
    const value = this._numbers.get(entityId);
    if (value === undefined) return;
    await this._call("number", "set_value", { entity_id: entityId, value });
    // Laisse le temps à Home Assistant de renvoyer le nouvel état
    window.setTimeout(() => {
      if (this._numbers.get(entityId) === value) {
        this._numbers.delete(entityId);
        this._forceRender();
      }
    }, NUMBER_ECHO_MS);
  }

  /** Consigne de la clim : affichée tout de suite, envoyée après une pause. */
  private _setpoint(direction: number): void {
    const pane = this._pane("climate");
    const sp = pane?.setpoint;
    if (!pane || !sp) return;
    const next = Math.min(sp.max, Math.max(sp.min, Number((sp.value + direction * sp.step).toFixed(2))));
    this._pending.climate = next;
    this._forceRender();

    this._timers.cancel("hold:climate");
    this._timers.start("send:climate", SEND_DELAY_MS, () => void this._sendSetpoint(pane.entities, next));
  }

  private async _sendSetpoint(entities: string[], temperature: number): Promise<void> {
    // Seules les clims en marche reçoivent la consigne
    const ids = entities.filter((id) => isClimateOn(this._state(id)));
    if (ids.length) await this._call("climate", "set_temperature", { entity_id: ids, temperature });
    this._releasePendingLater("climate");
  }

  // --- Curseurs ---------------------------------------------------------------

  private _onPointerDown(event: PointerEvent): void {
    const slider = (event.target as HTMLElement).closest<HTMLElement>(".slider");
    if (!slider || event.button > 0) return;
    const kind = slider.dataset.kind as "lights" | "fans";
    event.preventDefault();
    slider.setPointerCapture(event.pointerId);
    this._dragging = { kind, slider };
    const move = (e: PointerEvent) => this._dragTo(e.clientX);
    const end = (e: PointerEvent) => {
      slider.removeEventListener("pointermove", move);
      slider.removeEventListener("pointerup", end);
      slider.removeEventListener("pointercancel", end);
      this._dragTo(e.clientX);
      this._commit(kind);
    };
    slider.addEventListener("pointermove", move);
    slider.addEventListener("pointerup", end);
    slider.addEventListener("pointercancel", end);
    this._dragTo(event.clientX);
  }

  private _dragTo(clientX: number): void {
    if (!this._dragging) return;
    const { slider, kind } = this._dragging;
    const rect = slider.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const value = snap(ratio * 100, this._pane(kind)?.step ?? 1);
    this._pending[kind] = value;
    slider.style.setProperty("--value", String(value));
    slider.classList.toggle("zero", value === 0);
    slider.setAttribute("aria-valuenow", String(value));
    slider.setAttribute("aria-valuetext", `${value} %`);
    const valueLabel = slider.closest(".pane")?.querySelector(".value");
    if (valueLabel) valueLabel.textContent = `${value} %`;
  }

  private _onKeyDown(event: KeyboardEvent): void {
    if (event.key === "Enter" && (event.target as HTMLElement).dataset?.action === "time") {
      this._sendTime(event.target as HTMLInputElement);
      return;
    }
    const tab = (event.target as HTMLElement).closest<HTMLElement>('[role="tab"]');
    if (tab) {
      this._onTabKey(event, tab);
      return;
    }
    const slider = (event.target as HTMLElement).closest<HTMLElement>(".slider");
    if (!slider) return;
    const kind = slider.dataset.kind as "lights" | "fans";
    const pane = this._pane(kind);
    const current = this._pending[kind] ?? pane?.level ?? 0;
    const value = sliderKeyValue(event.key, current, pane?.step ?? 1);
    if (value === undefined) return;
    event.preventDefault();
    // Valeur affichée tout de suite, envoyée après une pause : une touche
    // maintenue n'envoie qu'un appel
    this._pending[kind] = value;
    this._timers.cancel(`hold:${kind}`);
    this._forceRender();
    this._timers.start(`send:${kind}`, SEND_DELAY_MS, () => this._commit(kind));
  }

  /** Onglets des réglages : flèches, Origine et Fin passent d'un onglet à l'autre. */
  private _onTabKey(event: KeyboardEvent, tab: HTMLElement): void {
    const tabs = [...this._root.querySelectorAll<HTMLElement>('[role="tab"]')];
    const move = TAB_KEYS[event.key];
    if (!move) return;
    const next = tabs[move(tabs.indexOf(tab), tabs.length)];
    event.preventDefault();
    this._tab = next.dataset.tab as SettingTab["id"];
    this._draw();
    this._root.querySelector<HTMLElement>(`[role="tab"][data-tab="${this._tab}"]`)?.focus({ preventScroll: true });
  }

  /** Envoie la valeur du curseur et garde l'affichage le temps de la réponse. */
  private _commit(kind: "lights" | "fans"): void {
    const value = this._pending[kind];
    this._dragging = undefined;
    this._timers.cancel(`send:${kind}`);
    const pane = this._pane(kind);
    if (value === undefined || !pane) return;

    for (const { domain, service, data } of levelCalls(kind, pane.entities, value)) {
      void this._call(domain, service, data);
    }

    this._releasePendingLater(kind);
    this._forceRender();
  }

  /** Retire la valeur en attente après PENDING_HOLD_MS, le temps que l'état revienne. */
  private _releasePendingLater(kind: keyof Pending): void {
    this._timers.start(`hold:${kind}`, PENDING_HOLD_MS, () => {
      delete this._pending[kind];
      this._forceRender();
    });
  }
}
