// Onglets de réglages : quelles entités de la pièce, dans quel ordre, avec
// quels textes.

import type { StringKey, Translate } from "./i18n.js";
import type { IconName } from "./icons.js";
import type { LuminaKey, RoomEntities } from "./room.js";

export type SettingKind = "number" | "time" | "select" | "switch";

export interface SettingRow {
  key: LuminaKey;
  entity: string;
  kind: SettingKind;
  label: string;
  help?: string;
  /** Libellés des options d'une liste de choix. */
  options?: Record<string, string>;
  /** Aide propre à l'option choisie, à la place de `help`. */
  optionHelp?: Record<string, string>;
}

export interface SettingTab {
  id: "lights" | "fans" | "climate" | "night" | "presence";
  label: string;
  icon: IconName;
  rows: SettingRow[];
}

const ALL_ANY: Record<string, StringKey> = { all: "o_all", any: "o_any" };
const CLIMATE_ACTIONS: Record<string, StringKey> = {
  off: "o_climate_off",
  eco: "o_climate_eco",
  setback: "o_climate_setback",
  none: "o_climate_none",
};
const FANS_WITH_CLIMATE: Record<string, StringKey> = { normal: "o_fans_normal", mix: "o_fans_mix", off: "o_fans_off" };
const BEDTIME: Record<string, StringKey> = {
  override: "o_bedtime_override",
  until_vacant: "o_bedtime_until_vacant",
  until_wake: "o_bedtime_until_wake",
};
const BEDTIME_HELP: Record<string, StringKey> = {
  override: "h_bedtime_override",
  until_vacant: "h_bedtime_until_vacant",
  until_wake: "h_bedtime_until_wake",
};

type RowSpec = [LuminaKey, SettingKind, StringKey, StringKey?, Record<string, StringKey>?, Record<string, StringKey>?];

const TABS: { id: SettingTab["id"]; label: StringKey; icon: IconName; rows: RowSpec[] }[] = [
  {
    id: "lights",
    label: "tab_lights",
    icon: "lightbulb",
    rows: [
      ["auto_lights", "switch", "s_auto"],
      ["lux_threshold", "number", "s_lux_threshold"],
      ["day_brightness", "number", "s_day_brightness"],
      // Lumina 0.13
      ["evening_brightness", "number", "s_evening_brightness"],
      ["night_brightness", "number", "s_night_brightness", "h_night_brightness"],
      ["day_color_temp", "number", "s_day_color_temp", "h_color_temp"],
      ["evening_color_temp", "number", "s_evening_color_temp", "h_color_temp"],
      ["night_color_temp", "number", "s_night_color_temp", "h_color_temp"],
      ["light_off_delay", "number", "s_light_off_delay"],
      ["night_light_off_delay", "number", "s_night_light_off_delay"],
      ["light_warning_duration", "number", "s_light_warning_duration", "h_light_warning_duration"],
      ["daylight_off_lux", "number", "s_daylight_off_lux", "h_daylight_off_lux"],
      // Lumina 0.15, pièce sans capteur de luminosité
      ["sunset_advance", "number", "s_sunset_advance", "h_sun_margin"],
      ["sunrise_delay", "number", "s_sunrise_delay", "h_sun_margin"],
      ["lights_mode", "select", "s_lights_mode", undefined, ALL_ANY],
    ],
  },
  {
    id: "fans",
    label: "tab_fans",
    icon: "fan",
    rows: [
      ["auto_fans", "switch", "s_auto"],
      ["temperature_threshold", "number", "s_temperature_threshold"],
      ["night_temperature_threshold", "number", "s_night_temperature_threshold"],
      ["fan_min_speed", "number", "s_fan_min_speed", "h_fan_min_speed"],
      ["fan_speed_range", "number", "s_fan_speed_range", "h_fan_speed_range"],
      ["fan_off_delay", "number", "s_fan_off_delay"],
      ["night_fan_off_delay", "number", "s_night_fan_off_delay"],
      ["fans_mode", "select", "s_fans_mode", undefined, ALL_ANY],
    ],
  },
  {
    id: "climate",
    label: "tab_climate",
    icon: "climate",
    rows: [
      ["auto_climate", "switch", "s_auto"],
      ["climate_vacant_day", "select", "s_climate_vacant_day", "h_climate_vacant", CLIMATE_ACTIONS],
      ["climate_vacant_night", "select", "s_climate_vacant_night", "h_climate_vacant_night", CLIMATE_ACTIONS],
      ["climate_vacant_delay", "number", "s_climate_vacant_delay", "h_climate_vacant_delay"],
      // Lumina 0.16
      ["evening_climate_temperature", "number", "s_evening_climate_temperature", "h_evening_climate_temperature"],
      ["fans_with_climate", "select", "s_fans_with_climate", undefined, FANS_WITH_CLIMATE],
      ["fan_mix_speed", "number", "s_fan_mix_speed"],
    ],
  },
  {
    id: "night",
    label: "tab_night",
    icon: "moon",
    rows: [
      ["forced_night", "switch", "s_forced_night", "h_forced_night"],
      ["sleeping", "switch", "s_sleeping", "h_sleeping"],
      // Lumina 0.13
      ["evening_start", "time", "s_evening_start", "h_evening_window"],
      ["night_start", "time", "s_night_start", "h_night_window"],
      ["night_end", "time", "s_night_end"],
      // Lumina 0.11, avec Workday ou un calendrier de vacances
      ["night_end_day_off", "time", "s_night_end_day_off", "h_night_end_day_off"],
      ["night_end_holidays", "time", "s_night_end_holidays", "h_night_end_holidays"],
      ["bedtime_gesture", "select", "s_bedtime_gesture", undefined, BEDTIME, BEDTIME_HELP],
      ["sleep_brightness", "number", "s_sleep_brightness", "h_sleep_brightness"],
      // Lumina avant 0.10
      ["night_override_until_morning", "switch", "s_night_override_until_morning", "h_night_override_until_morning"],
    ],
  },
  {
    id: "presence",
    label: "tab_presence",
    icon: "presence",
    rows: [
      ["vacancy_confirmation", "number", "s_vacancy_confirmation", "h_vacancy_confirmation"],
      ["override_duration", "number", "s_override_duration", "h_override_duration"],
    ],
  },
];

/** Onglets de réglages, limités aux entités qui existent pour la pièce. */
export function settingTabs(room: RoomEntities, t: Translate): SettingTab[] {
  return TABS.map((tab) => ({
    id: tab.id,
    label: t(tab.label),
    icon: tab.icon,
    rows: tab.rows
      .filter(([key]) => room[key])
      .map(([key, kind, label, help, options, optionHelp]) => ({
        key,
        entity: room[key]!,
        kind,
        label: t(rowLabel(room, key, label)),
        help: help ? t(help) : undefined,
        options: options && translateValues(options, t),
        optionHelp: optionHelp && translateValues(optionHelp, t),
      })),
  })).filter((tab) => tab.rows.length > 0);
}

/** Avec des fins de nuit de repos ou de vacances, la fin de nuit seule vaut pour la semaine. */
function rowLabel(room: RoomEntities, key: LuminaKey, label: StringKey): StringKey {
  return key === "night_end" && (room.night_end_day_off || room.night_end_holidays) ? "s_night_end_workday" : label;
}

function translateValues(keys: Record<string, StringKey>, t: Translate): Record<string, string> {
  return Object.fromEntries(Object.entries(keys).map(([option, key]) => [option, t(key)]));
}
