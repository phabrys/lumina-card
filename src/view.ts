// Calcule ce qui est affiché d'une pièce à un instant donné, sans DOM : phrase
// principale, notes et panneaux. Couvert par test/model.test.mjs.

import type { CardConfig, PaneKind } from "./config.js";
import { formatClock, formatCountdown, formatDay, formatSince, joinWords } from "./format.js";
import {
  friendly,
  isClimateOn,
  isOn,
  isSilent,
  languageOf,
  num,
  parseDate,
  type Hass,
  type HassEntity,
} from "./hass.js";
import { translator, type StringKey, type Translate } from "./i18n.js";
import { ambient, climatePane, fansPane, lightsPane } from "./panes.js";
import { deviceOf, resolveRoom, roomName, type RoomEntities, type RoomStateAttributes } from "./room.js";
import type {
  AutoState,
  GroupState,
  NowLine,
  NowState,
  Pane,
  Pending,
  RoomView,
  Scheduled,
  ViewContext,
} from "./view-types.js";

/** Note d'un groupe dont l'automatisme est en pause. */
export const PAUSED_NOTE: Record<PaneKind, StringKey> = {
  lights: "note_lights_paused",
  fans: "note_fans_paused",
  climate: "note_climate_paused",
};

/** Échéance en pièce vide de l'action sur la clim ; à défaut, la consigne relevée (ou abaissée). */
const CLIMATE_VACANT_IN: Partial<Record<string, StringKey>> = { off: "climate_off_in", eco: "climate_eco_in" };

const HOLD_INACTIVE = new Set(["off", "idle", "standby", "paused", "unavailable", "unknown", "not_home", "closed"]);

/**
 * Calcule l'affichage d'une pièce. `now` est passé explicitement pour que les
 * comptes à rebours soient testables.
 */
export function buildView(hass: Hass, config: CardConfig, now: Date, pending: Pending = {}): RoomView {
  const language = languageOf(hass);
  const t = translator(language);
  const room = resolveRoom(hass, deviceOf(hass, config));
  const name = roomName(hass, config, room);
  const empty: Omit<RoomView, "status" | "now"> = {
    name,
    night: false,
    evening: false,
    forcedNight: false,
    sleeping: false,
    notes: [],
    enables: {},
    last: null,
    panes: [],
    ambient: [],
    ticking: false,
    entities: room,
  };

  if (!room.room_state) {
    return { ...empty, status: "missing", now: { text: t("missing"), icon: "alert", tone: "alert" } };
  }
  const roomState = hass.states[room.room_state];
  if (!roomState || roomState.state === "unavailable" || roomState.state === "unknown") {
    return { ...empty, status: "unavailable", now: { text: t("unavailable"), icon: "alert", tone: "alert" } };
  }

  const ctx = viewContext(hass, room, roomState, t, language, now);
  const groups = groupStates(ctx);
  const { line, notes, ticking } = nowState(ctx, groups, vacantSchedule(ctx));
  // Un détecteur muet passe devant tout : la pièce ne peut plus être suivie correctement.
  const sensorNotes = [deadSensorsNote(ctx), silentClimateNote(ctx)].filter((note) => note !== null);
  const restart = climateRestart(ctx);

  return {
    status: "ok",
    name,
    night: ctx.night,
    evening: ctx.a.period === "evening",
    forcedNight: isOn(hass, room.forced_night),
    sleeping: ctx.sleeping,
    now: line,
    notes: [...sensorNotes, ...notes, ...(restart ? [restart] : []), ...secondaryNotes(ctx, groups, line)],
    enables: line.action?.kind === "enable" ? {} : pausedEntities(groups, t),
    last: lastAction(ctx),
    panes: buildPanes(ctx, groups, config, pending),
    ambient: config.hide_ambient ? [] : ambient(ctx),
    ticking: ticking || restart !== null,
    entities: room,
  };
}

function viewContext(
  hass: Hass,
  room: RoomEntities,
  roomState: HassEntity,
  t: Translate,
  language: string,
  now: Date,
): ViewContext {
  const a: RoomStateAttributes = roomState.attributes;
  const night = a.period === "night";
  // En sommeil, Lumina applique les réglages de nuit, sieste comprise.
  const sleeping = a.sleeping === true;
  return {
    hass,
    room,
    a,
    t,
    language,
    now,
    night,
    nightRules: night || sleeping,
    sleeping,
    // « En sommeil » et « Contrôle manuel » ne disent pas si la pièce est occupée.
    occupied: typeof a.occupied === "boolean" ? a.occupied : roomState.state !== "vacant",
    presumed: sleeping && a.presumed_occupied === true,
    wake: Array.isArray(a.overrides_until_wake),
    clock: (date) => formatClock(date, language),
    countdown: (date) => formatCountdown(date.getTime() - now.getTime()),
  };
}

/** Groupes présents dans la pièce, avec leur automatisme et leur contrôle manuel. */
function groupStates(ctx: ViewContext): GroupState[] {
  const { hass, room, a, t, night, wake } = ctx;
  // Contrôles manuels « jusqu'au réveil » (Lumina 0.10), « jusqu'au matin »
  // publiés depuis 0.9.2, déduits de l'heure de fin de nuit avant.
  const morningKinds = wake ? a.overrides_until_wake : a.overrides_until_morning;
  const untilMorning = (kind: PaneKind, until: Date | null): boolean =>
    Array.isArray(morningKinds)
      ? morningKinds.includes(kind)
      : night && isOn(hass, room.night_override_until_morning) && !!until && isNightEnd(hass, room.night_end, until);
  const specs: { kind: PaneKind; ids?: string[]; autoEntity?: string; overrideUntil?: string | null; word: string }[] =
    [
      {
        kind: "lights",
        ids: a.lights,
        autoEntity: room.auto_lights,
        overrideUntil: a.lights_override_until,
        word: t("w_lights"),
      },
      {
        kind: "fans",
        ids: a.fans,
        autoEntity: room.auto_fans,
        overrideUntil: a.fans_override_until,
        word: t("w_fans"),
      },
      {
        kind: "climate",
        ids: a.climates,
        autoEntity: room.auto_climate,
        overrideUntil: a.climate_override_until,
        word: t("w_climate"),
      },
    ];
  return specs
    .filter((spec) => spec.ids?.length)
    .map(({ kind, ids, autoEntity, overrideUntil, word }) => {
      const auto = autoState(hass, autoEntity, overrideUntil);
      const until = parseDate(overrideUntil);
      const manual = auto === "manual";
      return {
        kind,
        ids: ids ?? [],
        auto,
        autoEntity,
        until,
        word,
        morning: manual && untilMorning(kind, until),
        untilVacant: manual && !!a.overrides_until_vacant?.includes(kind),
      };
    });
}

/** Échéances en pièce vide, de la plus proche à la plus lointaine : extinctions, puis action sur la clim. */
function vacantSchedule(ctx: ViewContext): Scheduled[] {
  const { hass, a, t } = ctx;
  const scheduled: Scheduled[] = [];
  const lightsOffAt = parseDate(a.lights_off_at);
  const fansOffAt = parseDate(a.fans_off_at);
  const climateAt = parseDate(a.climate_vacant_at);
  if (lightsOffAt) scheduled.push({ at: lightsOffAt, text: (d) => t("lights_off_in", { t: d }) });
  if (fansOffAt) scheduled.push({ at: fansOffAt, text: (d) => t("fans_off_in", { t: d }) });
  const climateIds = a.climates ?? [];
  const climateOn = climateIds.some((id) => isClimateOn(hass.states[id]));
  const action = a.climate_vacant_action;
  if (climateAt && climateOn && action && action !== "none") {
    const heating = climateIds.some((id) => hass.states[id]?.state === "heat");
    const key = CLIMATE_VACANT_IN[action] ?? (heating ? "climate_setback_heat_in" : "climate_setback_in");
    scheduled.push({ at: climateAt, text: (d) => t(key, { t: d }) });
  }
  return scheduled.sort((x, y) => x.at.getTime() - y.at.getTime());
}

/** Phrase principale : la situation la plus importante de la pièce, avec ses notes. */
function nowState(ctx: ViewContext, groups: GroupState[], scheduled: Scheduled[]): NowState {
  const { hass, a, t, night, occupied, countdown } = ctx;
  const lightsOffAt = parseDate(a.lights_off_at);
  const vacancyAt = parseDate(a.vacancy_at);
  const manual = groups.filter((g) => g.auto === "manual");

  if (a.lights_warning && lightsOffAt) {
    return {
      line: { text: t("warning", { t: countdown(lightsOffAt) }), icon: "timer", tone: "countdown" },
      notes: [t("note_warning")],
      ticking: true,
    };
  }
  if (ctx.sleeping) return sleepState(ctx, manual, scheduled);
  if (manual.length) return { line: manualLine(ctx, manual), notes: [], ticking: false };
  if (a.vacancy_pending && vacancyAt) {
    return {
      line: { text: t("vacancy", { t: countdown(vacancyAt) }), icon: "timerOutline", tone: "countdown" },
      notes: [],
      ticking: true,
    };
  }
  if (!occupied && scheduled.length) {
    const [first, ...rest] = scheduled;
    return {
      line: { text: first.text(countdown(first.at)), icon: "timerOutline", tone: "countdown" },
      notes: rest.map((next) => next.text(countdown(next.at))),
      ticking: true,
    };
  }
  if (groups.length && groups.every((g) => g.auto === "paused")) {
    return {
      line: { text: t("paused"), icon: "pause", tone: "calm", action: { kind: "enable", label: t("enable") } },
      notes: [],
      ticking: false,
    };
  }
  // Pièce gardée occupée par une entité de maintien (TV…), sans détecteur actif
  if (occupied && a.presence_hold_active && !(a.presence_sensors ?? []).some((e) => isOn(hass, e))) {
    const holder = (a.presence_hold_entities ?? []).find((e) => {
      const state = hass.states[e];
      return state && !HOLD_INACTIVE.has(state.state);
    });
    return {
      line: { text: t("hold", { name: holder ? friendly(hass, holder) : "…" }), icon: "tv", tone: "occupied" },
      notes: [],
      ticking: false,
    };
  }
  const line: NowLine = occupied
    ? night
      ? { text: t("occupied_night"), icon: "moon", tone: "night" }
      : { text: t("occupied"), icon: "account", tone: "occupied" }
    : night
      ? { text: t("vacant_night"), icon: "moon", tone: "night" }
      : { text: t("vacant"), icon: "home", tone: "calm" };
  return { line, notes: [], ticking: false };
}

/** En sommeil : jusqu'à quand, lampes allumées à la main, prochaine extinction, dormeur présumé. */
function sleepState(ctx: ViewContext, manual: GroupState[], scheduled: Scheduled[]): NowState {
  const { hass, room, a, t, occupied, presumed, clock, countdown } = ctx;
  const sleepingUntil = parseDate(a.sleeping_until);
  const line: NowLine = {
    text: sleepingUntil ? t("sleeping", { h: clock(sleepingUntil) }) : t("sleeping_plain"),
    icon: "sleep",
    tone: "night",
    action: room.sleeping ? { kind: "wake", label: t("wake") } : undefined,
  };
  const notes: string[] = [];
  let ticking = false;
  // Une lampe allumée à la main garde la durée réglée, puis s'éteint.
  const timed = manual.filter((g) => !g.morning && !g.untilVacant);
  const until = earliest(timed.map((g) => g.until));
  if (until) notes.push(t("manual", { what: groupWords(timed, t), h: clock(until) }));
  if (!occupied && scheduled.length) {
    notes.push(scheduled[0].text(countdown(scheduled[0].at)));
    ticking = true;
  }
  const hasFansOrClimate = !!(a.fans?.length || a.climates?.length);
  if (presumed && !occupied && hasFansOrClimate) notes.push(t("note_presumed"));
  else if (a.sleep_source === "lights_off" && a.bedtime_gesture === "until_vacant") {
    notes.push(t("note_sleep_until_vacant"));
  } else if (a.sleep_source === "entity" && a.sleep_entity) {
    notes.push(t("note_sleep_entity", { name: friendly(hass, a.sleep_entity) }));
  }
  return { line, notes, ticking };
}

/**
 * Contrôle manuel : les groupes à durée réglée d'abord, avec leur échéance la
 * plus proche, puis ceux qui tiennent jusqu'au matin (ou au réveil).
 */
function manualLine(ctx: ViewContext, manual: GroupState[]): NowLine {
  const { room, t, wake, clock } = ctx;
  const timed = manual.filter((g) => !g.morning && !g.untilVacant);
  const morning = manual.filter((g) => g.morning);
  const until = earliest((timed.length ? timed : morning).map((g) => g.until));
  const h = until ? clock(until) : "…";
  let text: string;
  if (!timed.length && !morning.length) {
    text = t("manual_until_vacant");
  } else if (!timed.length) {
    text = t(wake ? "manual_wake" : "manual_morning", { what: groupWords(morning, t), h });
  } else if (morning.length) {
    text = t(wake ? "manual_mixed_wake" : "manual_mixed", {
      what: groupWords(timed, t),
      h,
      rest: groupWords(morning, t).toLowerCase(),
    });
  } else {
    text = t("manual", { what: groupWords(timed, t), h });
  }
  return {
    text,
    icon: "hand",
    tone: "manual",
    action: room.resume ? { kind: "resume", label: t("resume") } : undefined,
  };
}

/** Notes secondaires, par ordre d'importance, après celles de la phrase principale. */
function secondaryNotes(ctx: ViewContext, groups: GroupState[], line: NowLine): string[] {
  const { hass, room, a, t, night, sleeping, occupied, clock } = ctx;
  const has = (kind: PaneKind) => groups.some((g) => g.kind === kind);
  const paused = (kind: PaneKind) => groups.some((g) => g.kind === kind && g.auto === "paused");
  const notes: string[] = [];
  if (room.forced_night && isOn(hass, room.forced_night)) {
    const until = parseDate(hass.states[room.forced_night]?.attributes.until);
    notes.push(t("note_forced_night", { h: until ? clock(until) : "…" }));
  }
  // La phrase « tout est en pause » le dit déjà
  if (line.action?.kind !== "enable") {
    for (const g of groups) if (g.auto === "paused") notes.push(t(PAUSED_NOTE[g.kind]));
  }
  const applied = has("climate") && !occupied ? a.climate_vacant_applied : null;
  if (applied === "off") notes.push(t("note_climate_off"));
  else if (applied === "eco") notes.push(t("note_climate_eco"));
  else if (applied === "setback") notes.push(t("note_climate_setback"));
  if (has("lights") && a.daylight_locked) notes.push(t(a.illuminance_sensor ? "note_daylight" : "note_sun_up"));
  if (has("lights") && a.lights_held && !paused("lights")) {
    // Répit du réveil : jusqu'à une heure précise depuis Lumina 0.10.2
    const held = parseDate(a.wake_hold_until);
    notes.push(held ? t("note_lights_held_until", { h: clock(held) }) : t("note_lights_held"));
  }
  if (has("lights") && night && !sleeping && !paused("lights") && num(hass, room.night_brightness) === 0) {
    notes.push(t("note_no_night_light"));
  }
  return notes;
}

/** Clim à peine arrêtée : Lumina attend un peu avant de la relancer (Lumina 0.21). */
function climateRestart({ a, t, countdown }: ViewContext): string | null {
  const at = parseDate(a.climate_restore_at);
  return at && t("note_climate_restart", { t: countdown(at) });
}

/** Automatisme à réactiver depuis chaque note de pause. */
function pausedEntities(groups: GroupState[], t: Translate): Record<string, string> {
  const enables: Record<string, string> = {};
  for (const g of groups) if (g.auto === "paused" && g.autoEntity) enables[t(PAUSED_NOTE[g.kind])] = g.autoEntity;
  return enables;
}

/** « 12:56 · allume les lumières… » : le texte vient de Lumina, dans la langue de Home Assistant. */
function lastAction({ a, t, language, now, clock }: ViewContext): string | null {
  const at = parseDate(a.last_action_at);
  if (!a.last_action || !at) return null;
  const when =
    at.toDateString() === now.toDateString() ? clock(at) : t("day_at", { d: formatDay(at, language), h: clock(at) });
  return `${when} · ${a.last_action}`;
}

/**
 * Un panneau par groupe, sauf pour un groupe que Lumina ne gère plus
 * (automatisme en pause) ou masqué dans la configuration de la carte.
 */
function buildPanes(ctx: ViewContext, groups: GroupState[], config: CardConfig, pending: Pending): Pane[] {
  const { t, wake, clock } = ctx;
  const builders = { lights: lightsPane, fans: fansPane, climate: climatePane };
  return groups
    .filter((g) => g.auto !== "paused" && !config.hide_panes?.includes(g.kind))
    .map((g) => {
      const manualHint = g.untilVacant
        ? t("hint_manual_until_vacant")
        : g.morning
          ? t(wake ? "hint_manual_wake" : "hint_manual_morning")
          : t("hint_manual", { h: g.until ? clock(g.until) : "…" });
      return builders[g.kind](ctx, g, manualHint, pending[g.kind]);
    });
}

/** Date la plus proche, undefined si aucune. */
function earliest(dates: (Date | null)[]): Date | undefined {
  return dates.filter((d): d is Date => d !== null).sort((x, y) => x.getTime() - y.getTime())[0];
}

/** « Lumière et ventilateur » : les groupes nommés dans une phrase. */
function groupWords(groups: GroupState[], t: Translate): string {
  return joinWords(
    groups.map((g) => g.word),
    t("w_and"),
  );
}

/**
 * Détecteurs de présence muets (piles, connexion) : depuis quand, et ce que
 * Lumina en fait. Tous muets, il garde la pièce occupée ou, depuis Lumina
 * 0.12, n'éteint plus rien.
 */
function deadSensorsNote(ctx: ViewContext): string | null {
  const { hass, a, occupied, t, language, now } = ctx;
  const sensors: string[] = a.presence_sensors ?? [];
  const dead = sensors.filter((e) => isSilent(hass, e));
  if (!dead.length) return null;
  const first = earliest(dead.map((e) => parseDate(hass.states[e]?.last_changed)));
  const since = first ? formatSince(first, now, language, t) : "";
  if (dead.length < sensors.length) {
    return t("note_sensor_dead", {
      name: joinWords(
        dead.map((e) => friendly(hass, e)),
        t("w_and"),
      ),
      since,
    });
  }
  const plural = sensors.length > 1;
  if (occupied) return t(plural ? "note_sensors_unavailable" : "note_sensor_unavailable", { since });
  if (a.presence_unknown === true) return t(plural ? "note_sensors_blind" : "note_sensor_blind", { since });
  return t(plural ? "note_sensors_dead" : "note_sensor_dead_plain", { since });
}

/** Température ou humidité muettes : la carte ne les affiche plus, une note dit pourquoi. */
function silentClimateNote({ hass, a, t, language, now }: ViewContext): string | null {
  const silent = (entity: string | null | undefined): boolean => !!entity && isSilent(hass, entity);
  const temperature = silent(a.temperature_sensor);
  const humidity = silent(a.humidity_sensor);
  if (!temperature && !humidity) return null;
  // L'heure vient de Lumina : celle de Home Assistant repart à zéro au redémarrage.
  const from = parseDate(a.climate_sensor_silent_since);
  const since = from ? formatSince(from, now, language, t) : "";
  const key = temperature ? (humidity ? "note_climate_sensors" : "note_temperature_sensor") : "note_humidity_sensor";
  return t(key, { since });
}

/** L'échéance tombe-t-elle à l'heure de fin de nuit ? (contrôle manuel « jusqu'au matin ») */
function isNightEnd(hass: Hass, nightEnd: string | undefined, until: Date): boolean {
  const [h, m] = (nightEnd ? (hass.states[nightEnd]?.state ?? "") : "").split(":").map(Number);
  return Number.isFinite(h) && Number.isFinite(m) && until.getHours() === h && until.getMinutes() === m;
}

function autoState(hass: Hass, autoEntity: string | undefined, overrideUntil: unknown): AutoState {
  if (autoEntity && hass.states[autoEntity]?.state === "off") return "paused";
  if (overrideUntil) return "manual";
  return "auto";
}

/**
 * Tout ce qui est affiché sauf les textes de la phrase et des notes, où vivent
 * les comptes à rebours : si cette clé ne change pas d'une seconde à l'autre,
 * il suffit de mettre ces textes à jour.
 */
export function tickKey(view: RoomView): string {
  return JSON.stringify({ ...view, now: { ...view.now, text: "" }, notes: view.notes.length });
}
