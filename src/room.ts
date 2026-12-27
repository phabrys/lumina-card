// Pièce Lumina : ses entités, retrouvées dans les registres, et les attributs
// que publie son capteur d'état.

import type { CardConfig } from "./config.js";
import type { Hass, HassAttributes } from "./hass.js";

/**
 * Attributs du capteur d'état d'une pièce, publiés par l'intégration Lumina
 * (`RoomController.attributes`). Tous facultatifs : une version plus ancienne
 * de Lumina n'en publie qu'une partie. Les dates sont des textes ISO.
 */
export interface RoomStateAttributes extends HassAttributes {
  period?: "day" | "evening" | "night";
  occupied?: boolean;
  sleeping?: boolean;
  sleeping_until?: string | null;
  sleep_source?: string | null;
  sleep_entity?: string | null;
  presumed_occupied?: boolean;
  bedtime_gesture?: string;
  lights_held?: boolean;
  wake_hold_until?: string | null;
  daylight_locked?: boolean;
  vacancy_pending?: boolean;
  vacancy_at?: string | null;
  presence_hold_active?: boolean;
  presence_unknown?: boolean;
  lights_warning?: boolean;
  lights_off_at?: string | null;
  /** Délai d'extinction réel en secondes, retours rapides compris (Lumina 0.20.1). */
  lights_off_delay?: number;
  fans_off_at?: string | null;
  /** Délais réels en secondes, retours rapides compris (Lumina 0.21). */
  fans_off_delay?: number;
  climate_vacant_delay?: number;
  lights_override_until?: string | null;
  fans_override_until?: string | null;
  climate_override_until?: string | null;
  /** Groupes en contrôle manuel jusqu'au réveil (Lumina 0.10). */
  overrides_until_wake?: string[];
  /** Lumières éteintes à la main, tenues tant que la pièce reste occupée (Lumina 0.19). */
  overrides_until_vacant?: string[];
  /** Ancien nom de `overrides_until_wake` (Lumina 0.9.2). */
  overrides_until_morning?: string[];
  climate_running?: boolean;
  climate_vacant_action?: string;
  climate_vacant_at?: string | null;
  climate_vacant_applied?: string | null;
  /** Clim à peine arrêtée : heure de sa relance (Lumina 0.21). */
  climate_restore_at?: string | null;
  /** Dernière action de Lumina, avec sa raison (Lumina 0.21). */
  last_action?: string | null;
  last_action_at?: string | null;
  fans_with_climate?: string;
  /** Écart sous le seuil auquel les ventilateurs s'arrêtent, en °C. */
  temperature_hysteresis?: number;
  // Entités de la pièce
  presence_sensors?: string[];
  presence_hold_entities?: string[];
  illuminance_sensor?: string | null;
  temperature_sensor?: string | null;
  humidity_sensor?: string | null;
  /** Température ou humidité muettes : depuis quand (Lumina 0.21). */
  climate_sensor_silent_since?: string | null;
  lights?: string[];
  fans?: string[];
  climates?: string[];
}

/** Clés de traduction des entités Lumina, telles que définies par l'intégration. */
export type LuminaKey =
  | "room_state"
  | "apparent_temperature"
  | "auto_lights"
  | "auto_fans"
  | "auto_climate"
  | "forced_night"
  | "resume"
  | "lights_mode"
  | "fans_mode"
  | "night_start"
  | "night_end"
  | "night_override_until_morning"
  | "lux_threshold"
  | "day_brightness"
  | "night_brightness"
  | "day_color_temp"
  | "night_color_temp"
  | "light_off_delay"
  | "night_light_off_delay"
  | "light_warning_duration"
  | "daylight_off_lux"
  | "temperature_threshold"
  | "night_temperature_threshold"
  | "fan_min_speed"
  | "fan_speed_range"
  | "fan_off_delay"
  | "night_fan_off_delay"
  | "vacancy_confirmation"
  | "override_duration"
  | "climate_vacant_day"
  | "climate_vacant_night"
  | "climate_vacant_delay"
  | "fans_with_climate"
  | "fan_mix_speed"
  | "sleeping"
  | "bedtime_gesture"
  | "sleep_brightness"
  | "night_end_day_off"
  | "night_end_holidays"
  | "evening_start"
  | "evening_brightness"
  | "evening_color_temp"
  | "sunset_advance"
  | "sunrise_delay"
  | "evening_climate_temperature";

export type RoomEntities = Partial<Record<LuminaKey, string>>;

/** Appareils Lumina présents (une pièce = un appareil). */
export function luminaDevices(hass: Hass): string[] {
  const ids = new Set<string>();
  for (const entry of Object.values(hass.entities ?? {})) {
    if (entry.platform === "lumina" && entry.device_id) ids.add(entry.device_id);
  }
  return [...ids];
}

/** Appareil de la pièce, depuis `device` ou à défaut depuis `entity`. */
export function deviceOf(hass: Hass, config: CardConfig): string | undefined {
  if (config.device) return config.device;
  if (config.entity) return hass.entities?.[config.entity]?.device_id ?? undefined;
  return undefined;
}

/** Pièces déjà résolues, par registre : Home Assistant remplace l'objet
 * `hass.entities` à chaque changement du registre, pas à chaque changement d'état. */
const roomCache = new WeakMap<object, Map<string, RoomEntities>>();

/** Entités Lumina d'un appareil, indexées par clé de traduction. */
export function resolveRoom(hass: Hass, deviceId: string | undefined): RoomEntities {
  if (!deviceId) return {};
  const registry = hass.entities ?? {};
  let rooms = roomCache.get(registry);
  if (!rooms) roomCache.set(registry, (rooms = new Map<string, RoomEntities>()));
  let room = rooms.get(deviceId);
  if (room) return room;
  room = {};
  for (const entry of Object.values(registry)) {
    if (entry.platform === "lumina" && entry.device_id === deviceId && entry.translation_key) {
      room[entry.translation_key as LuminaKey] = entry.entity_id;
    }
  }
  rooms.set(deviceId, room);
  return room;
}

/** Entités de la pièce nommées par le capteur d'état : appareils, détecteurs, capteurs. */
export function roomStateEntities(a: RoomStateAttributes): string[] {
  const lists = [a.lights, a.fans, a.climates, a.presence_sensors, a.presence_hold_entities];
  const singles = [a.illuminance_sensor, a.temperature_sensor, a.humidity_sensor, a.sleep_entity];
  return [...lists.flatMap((ids) => ids ?? []), ...singles.filter((id): id is string => !!id)];
}

export function roomName(hass: Hass, config: CardConfig, room: RoomEntities): string {
  if (config.name) return config.name;
  const deviceId = deviceOf(hass, config);
  const device = deviceId ? hass.devices?.[deviceId] : undefined;
  const areaId = device?.area_id ?? (room.room_state ? hass.entities?.[room.room_state]?.area_id : undefined);
  if (areaId && hass.areas?.[areaId]) return hass.areas[areaId].name;
  return device?.name_by_user || device?.name || "Lumina";
}
