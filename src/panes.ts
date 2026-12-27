// Panneaux de la carte (lumières, ventilateurs, clim) et mesures d'ambiance :
// valeur affichée, commandes possibles et ce que Lumina fera ensuite.

import { formatClock, formatDelay, formatNumber } from "./format.js";
import { isClimateOn, isSilent, num, parseDate, type HassEntity } from "./hass.js";
import type { StringKey, Translate } from "./i18n.js";
import type { AmbientItem, AutoState, GroupState, Pane, Setpoint, ViewContext } from "./view-types.js";

/** Hystérésis des ventilateurs avant que Lumina ne la publie, en °C. */
const DEFAULT_HYSTERESIS = 1;

/** Action sur la clim en pièce vide ; à défaut, la consigne relevée (ou abaissée). */
const CLIMATE_VACANT_AFTER: Partial<Record<string, StringKey>> = {
  off: "hint_climate_off_after",
  eco: "hint_climate_eco_after",
};

/** Mode de la clim affiché dans son panneau. */
const HVAC_MODES: Partial<Record<string, StringKey>> = {
  cool: "hvac_cool",
  heat: "hvac_heat",
  heat_cool: "hvac_auto",
  auto: "hvac_auto",
  dry: "hvac_dry",
  fan_only: "hvac_fan_only",
};

/** Moyenne, null pour une liste vide. */
function average(values: number[]): number | null {
  return values.length ? values.reduce((x, y) => x + y, 0) / values.length : null;
}

function lightLevel(state: HassEntity | undefined): number | null {
  if (!state || state.state !== "on") return null;
  const brightness = state.attributes.brightness;
  return typeof brightness === "number" ? Math.round((brightness / 255) * 100) : null;
}

function lightDimmable(state: HassEntity | undefined): boolean {
  if (!state || !state.entity_id.startsWith("light.")) return false;
  const modes: string[] = state.attributes.supported_color_modes ?? [];
  return modes.some((m) => m !== "onoff");
}

export function lightsPane(ctx: ViewContext, group: GroupState, manualHint: string, pending: number | undefined): Pane {
  const { hass, room, t, language } = ctx;
  const { ids, auto } = group;
  const states = ids.map((id) => hass.states[id]);
  const onStates = states.filter((s) => s?.state === "on");
  const levels = onStates.map(lightLevel).filter((v): v is number => v !== null);
  const dimmable = states.some(lightDimmable);
  let level = dimmable ? Math.round(average(levels) ?? 0) : null;
  let on = onStates.length > 0;
  if (pending !== undefined) {
    level = dimmable ? pending : level;
    on = pending > 0;
  }

  let value = on ? (level !== null ? `${level} %` : t("on")) : t("off");
  if (ids.length > 1 && on && pending === undefined)
    value += ` · ${t("of_total", { n: onStates.length, total: ids.length })}`;

  // Teinte moyenne des lampes allumées en blanc, à la centaine de kelvins
  const kelvins = onStates
    .filter((s) => s?.attributes.color_mode === "color_temp" && typeof s.attributes.color_temp_kelvin === "number")
    .map((s) => s.attributes.color_temp_kelvin as number);
  const kelvin = average(kelvins);
  const detail = kelvin !== null ? `${formatNumber(Math.round(kelvin / 100) * 100, language)} K` : undefined;

  return {
    kind: "lights",
    title: t("lights"),
    entities: ids,
    on,
    level,
    step: 1,
    value,
    detail,
    hint: lightsHint(ctx, auto, manualHint, on),
    auto,
    autoEntity: room.auto_lights,
  };
}

/** Aide du panneau Lumière : ce que Lumina fera ensuite. */
function lightsHint(ctx: ViewContext, auto: AutoState, manualHint: string, on: boolean): string {
  const { hass, room, a, t, language, sleeping } = ctx;
  const night = ctx.nightRules;
  if (auto === "paused") return t("hint_paused");
  if (auto === "manual") return manualHint;
  if (on) {
    const delay =
      a.lights_off_delay ??
      num(hass, night ? (room.night_light_off_delay ?? room.light_off_delay) : room.light_off_delay);
    return delay !== null ? t("hint_lights_off_after", { d: formatDelay(delay, t) }) : t("hint_auto_on");
  }
  if (a.lights_held) {
    const held = parseDate(a.wake_hold_until);
    return held ? t("hint_lights_held_until", { h: formatClock(held, language) }) : t("hint_lights_held");
  }
  if (sleeping) {
    const nightLight = num(hass, room.sleep_brightness);
    return nightLight
      ? t("hint_sleep_night_light", { v: formatNumber(nightLight, language) })
      : t("hint_no_sleep_light");
  }
  if (a.daylight_locked) return t(a.illuminance_sensor ? "hint_daylight" : "hint_sun_up");
  if (night && num(hass, room.night_brightness) === 0) return t("hint_no_night");
  // Sans capteur de luminosité, Lumina 0.14 suit le soleil.
  if (!a.illuminance_sensor) {
    return hass.states["sun.sun"]?.state === "above_horizon"
      ? sunsetHint(num(hass, room.sunset_advance), t)
      : t("hint_lights_auto");
  }
  const threshold = num(hass, room.lux_threshold);
  return threshold !== null ? t("hint_lights_below", { v: formatNumber(threshold, language) }) : t("hint_lights_auto");
}

/** Sans capteur de luminosité, en journée : allumage avant le coucher du soleil (Lumina 0.15). */
function sunsetHint(advance: number | null, t: Translate): string {
  return advance ? t("hint_lights_before_sunset", { d: formatDelay(advance * 60, t) }) : t("hint_lights_after_sunset");
}

export function fansPane(ctx: ViewContext, group: GroupState, manualHint: string, pending: number | undefined): Pane {
  const { hass, room, t } = ctx;
  const { ids, auto } = group;
  const states = ids.map((id) => hass.states[id]);
  const onStates = states.filter((s) => s?.state === "on");
  const speeds = onStates
    .map((s) => (typeof s?.attributes.percentage === "number" ? s.attributes.percentage : null))
    .filter((v): v is number => v !== null);
  const adjustable = states.some((s) => s?.entity_id.startsWith("fan.") && "percentage" in (s.attributes ?? {}));
  let level = adjustable ? Math.round(average(speeds) ?? 0) : null;
  let on = onStates.length > 0;
  if (pending !== undefined) {
    level = adjustable ? pending : level;
    on = pending > 0;
  }

  const value = on ? (level !== null && level > 0 ? `${level} %` : t("fan_on")) : t("fan_off");

  // Un tour toutes les 2,4 s à basse vitesse, 0,45 s à pleine vitesse
  const spin = on ? 2.4 - ((level ?? 60) / 100) * 1.95 : undefined;

  const step = Math.max(1, Number(states.find((s) => s?.attributes.percentage_step)?.attributes.percentage_step ?? 1));
  return {
    kind: "fans",
    title: t("fans"),
    entities: ids,
    on,
    level,
    step,
    value,
    hint: fansHint(ctx, auto, manualHint, on),
    auto,
    autoEntity: room.auto_fans,
    spin,
  };
}

/** Aide du panneau Ventilateur : quand il démarre ou s'arrête. */
function fansHint(ctx: ViewContext, auto: AutoState, manualHint: string, on: boolean): string {
  const { hass, room, a, t, language, presumed } = ctx;
  const night = ctx.nightRules;
  if (auto === "paused") return t("hint_paused_fans");
  if (auto === "manual") return manualHint;
  if (a.climate_running && a.fans_with_climate === "mix") {
    const speed = num(hass, room.fan_mix_speed);
    return speed !== null ? t("hint_fans_mix", { v: formatNumber(speed, language) }) : t("hint_fans_mix_plain");
  }
  if (a.climate_running && a.fans_with_climate === "off") return t("hint_fans_climate_off");
  const threshold = num(
    hass,
    night ? (room.night_temperature_threshold ?? room.temperature_threshold) : room.temperature_threshold,
  );
  const silent = !!a.temperature_sensor && isSilent(hass, a.temperature_sensor);
  const humidity = !!a.humidity_sensor && !isSilent(hass, a.humidity_sensor);
  const measured = !!a.temperature_sensor && !silent && threshold !== null;
  if (on) {
    // Lumina arrête les ventilateurs un peu sous le seuil (hystérésis), mais
    // pas sur la température seule quand l'humidité attendue est muette
    if (measured && (humidity || !a.humidity_sensor)) {
      return t(humidity ? "hint_fans_stop_below_apparent" : "hint_fans_stop_below", {
        v: formatNumber(threshold - (a.temperature_hysteresis ?? DEFAULT_HYSTERESIS), language, 1),
      });
    }
    if (presumed) return t("hint_fans_until_wake");
    const delay =
      a.fans_off_delay ?? num(hass, night ? (room.night_fan_off_delay ?? room.fan_off_delay) : room.fan_off_delay);
    return delay !== null ? t("hint_fans_off_after", { d: formatDelay(delay, t) }) : t("hint_auto_on");
  }
  if (silent) return t("hint_fans_no_temperature");
  if (measured) {
    return t(humidity ? "hint_fans_at_apparent" : "hint_fans_at", { v: formatNumber(threshold, language, 1) });
  }
  return t("hint_fans_presence");
}

export function climatePane(
  ctx: ViewContext,
  group: GroupState,
  manualHint: string,
  pending: number | undefined,
): Pane {
  const { hass, room, a, t, language, presumed } = ctx;
  const night = ctx.nightRules;
  const { ids, auto } = group;
  const states = ids.map((id) => hass.states[id]).filter((s): s is HassEntity => !!s);
  const active = states.filter(isClimateOn);
  const main = active[0] ?? states[0];
  const on = active.length > 0;
  const mode = on ? main.state : "off";

  let value = t("off");
  if (on) {
    value = main.attributes.preset_mode === "eco" ? t("preset_eco") : t(HVAC_MODES[mode] ?? "on");
    if (ids.length > 1) value += ` · ${t("of_total", { n: active.length, total: ids.length })}`;
  }

  // Consigne réglable seulement quand la clim tourne et en publie une
  let setpoint: Setpoint | undefined;
  const target = main?.attributes.temperature;
  if (on && typeof target === "number") {
    setpoint = {
      value: pending ?? target,
      min: Number(main.attributes.min_temp ?? 7),
      max: Number(main.attributes.max_temp ?? 35),
      step: Number(main.attributes.target_temp_step ?? 0.5),
    };
  }

  let hint: string;
  const action: string | undefined = a.climate_vacant_action;
  const delay = a.climate_vacant_delay ?? num(hass, room.climate_vacant_delay);
  const restart = parseDate(a.climate_restore_at);
  // Lumina 0.16 : consigne de soirée, 0 = jamais allumée
  const evening = num(hass, room.evening_climate_temperature);
  if (auto === "paused") hint = t("hint_paused");
  else if (auto === "manual") hint = manualHint;
  else if (restart) hint = t("hint_climate_restart", { h: formatClock(restart, language) });
  else if (a.climate_vacant_applied) hint = t("hint_climate_restore");
  else if (!on) {
    hint = evening
      ? t("hint_climate_evening_on", { v: formatNumber(evening, language, 1) })
      : t("hint_climate_never_on");
  }
  // Lumina ne touche pas une clim en simple ventilation (depuis 0.9.0)
  else if (mode === "fan_only") hint = t("hint_climate_fan_only");
  // Pièce présumée occupée : aucune action en ton absence pendant le sommeil
  else if (presumed) hint = t("hint_climate_untouched_sleep");
  else if (!action || action === "none") hint = t(night ? "hint_climate_untouched_night" : "hint_climate_untouched");
  else if (delay === null) hint = t("hint_auto_on");
  else hint = t(CLIMATE_VACANT_AFTER[action] ?? "hint_climate_setback_after", { d: formatDelay(delay, t) });

  return {
    kind: "climate",
    title: t("climate"),
    entities: ids,
    on,
    level: null,
    step: 1,
    value,
    hint,
    auto,
    autoEntity: room.auto_climate,
    mode,
    setpoint,
  };
}

export function ambient(ctx: ViewContext): AmbientItem[] {
  const { hass, room, a, t, language } = ctx;
  const items: AmbientItem[] = [];
  const measured = num(hass, a.temperature_sensor);
  const apparent = num(hass, room.apparent_temperature);
  if (apparent !== null && room.apparent_temperature) {
    items.push({
      icon: "thermometer",
      entity: room.apparent_temperature,
      value: `${formatNumber(apparent, language, 1)} °C`,
      detail: t("apparent"),
      title: measured !== null ? t("measured", { v: formatNumber(measured, language, 1) }) : undefined,
    });
  } else if (measured !== null && a.temperature_sensor) {
    items.push({
      icon: "thermometer",
      entity: a.temperature_sensor,
      value: `${formatNumber(measured, language, 1)} °C`,
    });
  }
  const humidity = num(hass, a.humidity_sensor);
  if (humidity !== null && a.humidity_sensor) {
    items.push({ icon: "water", entity: a.humidity_sensor, value: `${formatNumber(humidity, language)} %` });
  }
  const lux = num(hass, a.illuminance_sensor);
  if (lux !== null && a.illuminance_sensor) {
    items.push({ icon: "brightness", entity: a.illuminance_sensor, value: `${formatNumber(lux, language)} lx` });
  }
  return items;
}
