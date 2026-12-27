// Valeurs atteintes par les boutons − / +, les curseurs et le clavier.

import type { NumberRange } from "./hass.js";

/**
 * Pas « confortable » pour un réglage : ~10 % de la valeur, sans dépasser
 * 1/40 de la plage, arrondi à 1, 2 ou 5 × 10ⁿ et au pas de l'entité.
 */
export function smartStep(value: number, step: number, min: number, max: number): number {
  const target = Math.max(step, Math.min(Math.abs(value) * 0.1, (max - min) / 40));
  const magnitude = 10 ** Math.floor(Math.log10(target));
  const nice = [1, 2, 5, 10].map((m) => m * magnitude).find((n) => n >= target) ?? target;
  return Math.max(step, Math.round(nice / step) * step);
}

/** Pas des durées, ronds à l'horloge : 30 s, 5 min, 15 min… (en secondes). */
const DURATION_STEPS = [1, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];

/**
 * Pas d'un réglage en secondes ou en minutes : comme smartStep, mais pris
 * parmi des durées rondes, pour que la valeur se lise bien (« 2 min 30 s »).
 */
export function durationStep(value: number, step: number, min: number, max: number, unit: "s" | "min"): number {
  const scale = unit === "min" ? 60 : 1;
  const target = Math.max(step, Math.min(Math.abs(value) * 0.1, (max - min) / 40)) * scale;
  const nice = DURATION_STEPS.find((n) => n >= target && (n / scale) % step === 0);
  return nice !== undefined ? nice / scale : smartStep(value, step, min, max);
}

/** Arrondit au palier le plus proche ; 0 et 100 restent atteignables. */
export function snap(value: number, step: number): number {
  if (value >= 100 - step / 2) return 100;
  return Math.min(100, Math.max(0, Math.round(Math.round(value / step) * step)));
}

/** Valeur suivante d'un réglage : sur un multiple du pas confortable, dans ses bornes. */
export function nextValue(current: number, direction: number, range: NumberRange, unit: string | undefined): number {
  const { min, max, step } = range;
  const increment =
    unit === "s" || unit === "min" ? durationStep(current, step, min, max, unit) : smartStep(current, step, min, max);
  // Arrondi au multiple de l'incrément, pour rester sur des valeurs rondes
  const next =
    direction > 0
      ? Math.floor(current / increment + 1e-9) * increment + increment
      : Math.ceil(current / increment - 1e-9) * increment - increment;
  return Math.min(max, Math.max(min, Number(next.toFixed(6))));
}

/** Valeur d'un curseur (0 à 100) après une touche, undefined si elle ne le règle pas. */
export function sliderKeyValue(key: string, current: number, step: number): number | undefined {
  if (key === "Home") return 0;
  if (key === "End") return 100;
  const small = Math.max(5, step);
  const big = Math.max(20, step);
  const delta = {
    ArrowRight: small,
    ArrowUp: small,
    ArrowLeft: -small,
    ArrowDown: -small,
    PageUp: big,
    PageDown: -big,
  }[key];
  return delta === undefined ? undefined : snap(Math.min(100, Math.max(0, current + delta)), step);
}
