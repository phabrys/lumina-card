// Home Assistant vu par la carte : types minimaux et lecture des états.

/** Attributs d'entité lus par la carte ; les autres restent de type inconnu. */
export interface HassAttributes {
  [key: string]: unknown;
  friendly_name?: string;
  unit_of_measurement?: string;
  // Lumière
  brightness?: number;
  color_mode?: string;
  color_temp_kelvin?: number;
  supported_color_modes?: string[];
  // Ventilateur
  percentage?: number;
  percentage_step?: number;
  // Clim
  preset_mode?: string;
  temperature?: number;
  min_temp?: number;
  max_temp?: number;
  target_temp_step?: number;
  // Réglages Lumina (number, select) et switch de nuit forcée
  min?: number;
  max?: number;
  step?: number;
  options?: string[];
  until?: string | null;
}

export interface HassEntity {
  entity_id: string;
  state: string;
  attributes: HassAttributes;
  last_changed?: string;
}

export interface EntityRegistryEntry {
  entity_id: string;
  device_id?: string | null;
  area_id?: string | null;
  platform?: string;
  translation_key?: string | null;
}

export interface Hass {
  states: Record<string, HassEntity>;
  entities?: Record<string, EntityRegistryEntry>;
  devices?: Record<string, { id: string; name?: string | null; name_by_user?: string | null; area_id?: string | null }>;
  areas?: Record<string, { area_id: string; name: string }>;
  language?: string;
  locale?: { language?: string };
  callService(domain: string, service: string, data?: Record<string, unknown>): Promise<unknown>;
}

export function languageOf(hass: Hass): string {
  return hass.locale?.language ?? hass.language ?? "fr";
}

export function parseDate(value: unknown): Date | null {
  if (typeof value !== "string" && !(value instanceof Date)) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function num(hass: Hass, entityId: string | undefined | null): number | null {
  if (!entityId) return null;
  const state = hass.states[entityId];
  if (!state || state.state === "unavailable" || state.state === "unknown") return null;
  const value = Number(state.state);
  return Number.isFinite(value) ? value : null;
}

/** Capteur sans valeur : absent, indisponible ou encore inconnu. */
export function isSilent(hass: Hass, entityId: string): boolean {
  const state = hass.states[entityId]?.state;
  return state === undefined || state === "unavailable" || state === "unknown";
}

export function isOn(hass: Hass, entityId: string | undefined): boolean {
  return !!entityId && hass.states[entityId]?.state === "on";
}

export function friendly(hass: Hass, entityId: string): string {
  return hass.states[entityId]?.attributes.friendly_name ?? entityId;
}

/** États d'une clim qui ne la comptent pas comme allumée. */
const CLIMATE_OFF = new Set(["off", "unavailable", "unknown"]);

export function isClimateOn(state: HassEntity | undefined): boolean {
  return !!state && !CLIMATE_OFF.has(state.state);
}

/** Bornes et pas d'une valeur réglable. */
export interface NumberRange {
  min: number;
  max: number;
  step: number;
}

/** Bornes et pas d'un réglage numérique, avec les valeurs par défaut de Home Assistant. */
export function numberRange(state: HassEntity): NumberRange {
  const a = state.attributes;
  return { min: Number(a.min ?? 0), max: Number(a.max ?? 100), step: Number(a.step ?? 1) };
}
