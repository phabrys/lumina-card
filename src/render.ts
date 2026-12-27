// Rendu de la vue principale : en-tête, phrase, notes, panneaux et ambiance.
// Fonctions sans état, de la vue calculée vers du HTML.

import { controlsOf, type CardConfig, type PaneKind } from "./config.js";
import { esc } from "./dom.js";
import { formatValue } from "./format.js";
import type { HassEntity } from "./hass.js";
import type { Translate } from "./i18n.js";
import { svg, type IconName } from "./icons.js";
import type { Pane, Pending, RoomView, Setpoint } from "./view-types.js";

/** Ce que le rendu lit de la carte, en plus de la vue. */
export interface RenderContext {
  config: CardConfig;
  language: string;
  t: Translate;
  /** Toutes les notes affichées, au lieu des deux premières. */
  notesOpen: boolean;
  /** Valeurs choisies, en attente de la réponse de Home Assistant. */
  pending: Pending;
  /** Réglages numériques en attente d'envoi, par entité. */
  numbers: ReadonlyMap<string, number>;
  state: (entityId: string) => HassEntity | undefined;
}

const PANE_ICONS: Record<PaneKind, [IconName, IconName]> = {
  lights: ["lightbulb", "lightbulbOff"],
  fans: ["fan", "fanOff"],
  climate: ["climate", "climateOff"],
};

function paneIcon(pane: Pane): IconName {
  return PANE_ICONS[pane.kind][pane.on ? 0 : 1];
}

/** Les deux premières notes, et toutes celles qui portent un bouton : une commande ne se cache pas. */
export function shownNotes(view: RoomView, open: boolean): string[] {
  return open ? view.notes : view.notes.filter((note, index) => index < 2 || view.enables[note]);
}

export function renderMain(ctx: RenderContext, view: RoomView, hasSettings: boolean): string {
  const t = ctx.t;
  // Sans nom (option hide_name), l'en-tête ne garde que ses commandes :
  // pastilles à gauche, roue dentée à droite, et disparaît s'il n'en reste aucune.
  const hideName = Boolean(ctx.config.hide_name);
  const controls = `${view.status === "ok" ? (view.sleeping ? "" : renderPeriod(ctx, view)) + renderSleep(ctx, view) : ""}${
    hasSettings && view.status === "ok"
      ? `<button class="icon-btn settings" data-action="settings" title="${esc(t("settings"))}" aria-label="${esc(t("settings"))}">${svg("cog")}</button>`
      : ""
  }`;
  const header =
    hideName && !controls
      ? ""
      : `
    <header class="head${hideName ? " no-name" : ""}">
      ${hideName ? "" : `<div class="name">${esc(view.name)}</div>`}
      ${controls}
    </header>`;

  const now = view.now;
  const action = now.action
    ? `<button class="now-action" data-action="${now.action.kind}">${esc(now.action.label)}</button>`
    : "";
  // Un compte à rebours ne doit pas être lu à voix haute chaque seconde.
  const nowLine = `
    <div class="now" role="status" aria-live="${view.ticking ? "off" : "polite"}">
      <span class="now-icon">${svg(now.icon)}</span>
      <span class="now-text">${esc(now.text)}</span>
      ${action}
    </div>`;
  const shown = shownNotes(view, ctx.notesOpen);
  const toggle =
    view.notes.length > shownNotes(view, false).length
      ? `<li class="notes-toggle"><button data-action="notes" aria-expanded="${ctx.notesOpen}"
          ${ctx.notesOpen ? "" : `aria-label="${esc(t("notes_more_label"))}"`}>${esc(
            ctx.notesOpen ? t("notes_less") : t("notes_more", { n: view.notes.length - shown.length }),
          )}</button></li>`
      : "";
  const notes = view.notes.length
    ? `<ul class="notes">${shown.map((n) => renderNote(ctx, n, view.enables[n])).join("")}${toggle}</ul>`
    : "";

  if (view.status !== "ok") {
    return `<div class="card tone-alert">${header}${nowLine}</div>`;
  }

  const layout = controlsOf(ctx.config);
  const panes = !view.panes.length
    ? ""
    : layout === "compact"
      ? `<div class="panes compact">${view.panes.map((pane) => renderChip(ctx, pane)).join("")}</div>`
      : layout === "status"
        ? `<div class="lines">${view.panes.map((pane) => renderLine(ctx, pane)).join("")}</div>`
        : `<div class="panes">${view.panes.map((pane) => renderPane(ctx, pane)).join("")}</div>`;
  const ambient = view.ambient.length
    ? `<div class="ambient">${view.ambient
        .map(
          (item) =>
            `<button class="ambient-item" data-action="more-info" data-entity="${esc(item.entity)}"${
              item.title ? ` title="${esc(item.title)}"` : ""
            }>${svg(item.icon)}<b>${esc(item.value)}</b>${item.detail ? `<span>${esc(item.detail)}</span>` : ""}</button>`,
        )
        .join("")}</div>`
    : "";

  const last = view.last
    ? `<button class="last" data-action="more-info" data-entity="${esc(view.entities.room_state ?? "")}"
        title="${esc(t("last_action"))}" aria-label="${esc(`${t("last_action")} : ${view.last}`)}">${esc(view.last)}</button>`
    : "";

  return `<div class="card tone-${now.tone}">${header}${nowLine}${notes}${panes}${ambient}${last}</div>`;
}

/** Une note, avec de quoi réactiver l'automatisme en pause dont elle parle. */
function renderNote({ t }: RenderContext, text: string, enable: string | undefined): string {
  const button = enable
    ? `<button class="note-action" data-action="enable" data-entity="${esc(enable)}"
        aria-label="${esc(`${t("enable")} : ${text}`)}">${esc(t("enable"))}</button>`
    : "";
  return `<li class="note"><span class="note-text">${esc(text)}</span>${button}</li>`;
}

function renderPeriod(ctx: RenderContext, view: RoomView): string {
  const t = ctx.t;
  const forcedEntity = view.entities.forced_night;
  const label = view.night ? t("night") : view.evening ? t("evening") : t("day");
  // Nuit naturelle : rien à basculer. Sinon : forcer ou annuler la nuit.
  const actionable = !!forcedEntity && (!view.night || view.forcedNight);
  const title = view.forcedNight ? t("day_now") : view.night ? label : t("night_now");
  return `<button class="period ${view.night ? "night" : ""} ${view.forcedNight ? "forced" : ""}"
      data-action="period" ${actionable ? "" : "disabled"} title="${esc(title)}" aria-label="${esc(title)}">
      ${svg(view.night ? "moon" : "sun")}<span>${esc(label)}</span>
    </button>`;
}

/** Bouton Sommeil (Lumina 0.10) : endort ou réveille la pièce. En sommeil, il
 * remplace la pastille Jour / Nuit : le sommeil suit déjà les réglages de nuit. */
function renderSleep(ctx: RenderContext, view: RoomView): string {
  if (!view.entities.sleeping) return "";
  const t = ctx.t;
  const title = view.sleeping ? t("wake_now") : t("sleep_now");
  return `<button class="period sleep ${view.sleeping ? "sleeping" : ""}" data-action="sleep"
      aria-pressed="${view.sleeping}" title="${esc(title)}" aria-label="${esc(title)}">
      ${svg("sleep")}${view.sleeping ? `<span>${esc(t("sleep"))}</span>` : ""}
    </button>`;
}

/**
 * Panneau réduit (option `compact`) : icône pour allumer ou éteindre, valeur
 * qui ouvre la fiche et, en contrôle manuel, une main pour rendre la main.
 */
function renderChip(ctx: RenderContext, pane: Pane): string {
  const { t } = ctx;
  const value = pane.value;
  const setpoint = pane.setpoint ? renderSetpoint(ctx, pane.setpoint) : "";
  const manual =
    pane.auto === "manual" && pane.autoEntity
      ? `<button class="chip-manual" data-action="auto" data-kind="${pane.kind}" title="${esc(`${pane.hint}. ${t("tap_resume")}`)}"
        aria-label="${esc(`${pane.title} : ${t("pill_manual")}. ${t("tap_resume")}`)}">${svg("hand")}</button>`
      : "";
  const style = `--level:${pane.level ?? (pane.on ? 100 : 0)};${pane.spin ? `--spin:${pane.spin.toFixed(2)}s;` : ""}`;
  return `
    <section class="pane chip pane-${pane.kind} ${pane.on ? "on" : ""}" ${pane.mode ? `data-mode="${esc(pane.mode)}"` : ""} style="${style}">
      <button class="pane-icon" data-action="toggle" data-kind="${pane.kind}"
        aria-pressed="${pane.on}" title="${esc(t("toggle"))}" aria-label="${esc(`${pane.title} : ${t("toggle")}`)}">${svg(paneIcon(pane))}</button>
      <button class="pane-value" data-action="more-info" data-entity="${esc(pane.entities[0])}"
        title="${esc(pane.hint)}" aria-label="${esc(`${pane.title} : ${value}`)}">
        <span class="value">${esc(value)}</span>
      </button>
      ${setpoint}
      ${manual}
    </section>`;
}

/** Consigne de la clim : − / +, envoyée après une pause (voir _setpoint). */
function renderSetpoint(ctx: RenderContext, sp: Setpoint): string {
  const { t } = ctx;
  const language = ctx.language;
  return `<div class="stepper setpoint" role="group" aria-label="${esc(t("setpoint"))}">
      <button data-action="setpoint" data-dir="-1" ${sp.value <= sp.min ? "disabled" : ""}
        title="${esc(t("setpoint_down"))}" aria-label="${esc(t("setpoint_down"))}">${svg("minus")}</button>
      <div class="stepper-value ${ctx.pending.climate !== undefined ? "pending" : ""}">
        <span>${esc(formatValue(sp.value, sp.step, language))}&nbsp;°C</span>
      </div>
      <button data-action="setpoint" data-dir="1" ${sp.value >= sp.max ? "disabled" : ""}
        title="${esc(t("setpoint_up"))}" aria-label="${esc(t("setpoint_up"))}">${svg("plus")}</button>
    </div>`;
}

/** Pastille Auto / Manuel / En pause : met en pause, rend la main ou réactive. */
function renderPill(ctx: RenderContext, pane: Pane): string {
  const { t } = ctx;
  if (!pane.autoEntity) return "";
  const pillLabel =
    pane.auto === "auto" ? t("pill_auto") : pane.auto === "manual" ? t("pill_manual") : t("pill_paused");
  const pillTitle =
    pane.auto === "manual" ? t("tap_resume") : pane.auto === "paused" ? t("tap_enable") : t("tap_pause");
  const pillIcon: IconName = pane.auto === "auto" ? "auto" : pane.auto === "manual" ? "hand" : "pause";
  return `<button class="pill pill-${pane.auto}" data-action="auto" data-kind="${pane.kind}" title="${esc(pillTitle)}"
        aria-label="${esc(`${pane.title} : ${pillLabel}. ${pillTitle}`)}">${svg(pillIcon)}${esc(pillLabel)}</button>`;
}

/**
 * Ligne d'état (option `controls: status`) : ce que fait le groupe et ce que
 * Lumina fera ensuite, sans commande d'appareil. Les autres cartes de la page
 * commandent lumière, ventilateur et clim ; la pastille garde les gestes
 * propres à Lumina (pause, rendre la main) et la valeur ouvre la fiche.
 */
function renderLine(ctx: RenderContext, pane: Pane): string {
  const sp = pane.setpoint;
  const value = sp && pane.on ? `${pane.value} · ${formatValue(sp.value, sp.step, ctx.language)}\u00a0°C` : pane.value;
  const style = `--level:${pane.level ?? (pane.on ? 100 : 0)};${pane.spin ? `--spin:${pane.spin.toFixed(2)}s;` : ""}`;
  return `
    <section class="pane line pane-${pane.kind} ${pane.on ? "on" : ""}" ${pane.mode ? `data-mode="${esc(pane.mode)}"` : ""} style="${style}">
      <span class="pane-icon" aria-hidden="true">${svg(paneIcon(pane))}</span>
      <button class="pane-value" data-action="more-info" data-entity="${esc(pane.entities[0])}">
        <span class="line-head"><span class="pane-title">${esc(pane.title)}</span><span class="value">${esc(value)}</span></span>
        <span class="hint">${esc(pane.hint)}</span>
      </button>
      ${renderPill(ctx, pane)}
    </section>`;
}

function renderPane(ctx: RenderContext, pane: Pane): string {
  const { t } = ctx;
  const icon = paneIcon(pane);
  const pill = renderPill(ctx, pane);
  const level = pane.level ?? (pane.on ? 100 : 0);
  const slider = pane.setpoint
    ? renderSetpoint(ctx, pane.setpoint)
    : pane.level !== null
      ? `<div class="slider ${pane.level === 0 ? "zero" : ""}" role="slider" tabindex="0"
            aria-label="${esc(pane.title)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pane.level}" aria-valuetext="${pane.level} %"
            data-kind="${pane.kind}" style="--value:${pane.level}">
            <div class="slider-fill"></div><div class="slider-thumb"></div>
          </div>`
      : "";
  const style = `--level:${level};${pane.spin ? `--spin:${pane.spin.toFixed(2)}s;` : ""}`;
  return `
    <section class="pane pane-${pane.kind} ${pane.on ? "on" : ""}" ${pane.mode ? `data-mode="${esc(pane.mode)}"` : ""} style="${style}">
      <div class="pane-top">
        <button class="pane-icon" data-action="toggle" data-kind="${pane.kind}"
          aria-pressed="${pane.on}" title="${esc(t("toggle"))}" aria-label="${esc(`${pane.title} : ${t("toggle")}`)}">${svg(icon)}</button>
        ${pill}
      </div>
      <button class="pane-value" data-action="more-info" data-entity="${esc(pane.entities[0])}">
        <span class="pane-title">${esc(pane.title)}${pane.detail ? ` · ${esc(pane.detail)}` : ""}</span>
        <span class="value">${esc(pane.value)}</span>
      </button>
      ${slider}
      <div class="hint">${esc(pane.hint)}</div>
    </section>`;
}
