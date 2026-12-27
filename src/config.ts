// Configuration de la carte : options acceptées et vérification du YAML.

export type PaneKind = "lights" | "fans" | "climate";

export interface CardConfig {
  type: string;
  /** Appareil Lumina de la pièce (choisi dans l'éditeur). */
  device?: string;
  /** Alternative en YAML : n'importe quelle entité Lumina de la pièce. */
  entity?: string;
  name?: string;
  /** Pas de nom en tête de carte, quand la page ou la section nomme déjà la pièce. */
  hide_name?: boolean;
  hide_ambient?: boolean;
  /** Groupes sans panneau sur cette carte (Lumina continue de les gérer). */
  hide_panes?: PaneKind[];
  /** Pas de roue dentée : réglages inaccessibles depuis cette carte. */
  hide_settings?: boolean;
  /**
   * Affichage des groupes : `full` (panneaux avec curseur), `compact` (pastilles
   * avec commandes) ou `status` (lignes d'état sans commandes d'appareils, quand
   * d'autres cartes de la page commandent déjà lumière, ventilateur et clim).
   */
  controls?: Controls;
  /** Ancienne écriture de `controls: compact`, toujours acceptée. */
  compact?: boolean;
}

export type Controls = "full" | "compact" | "status";
const CONTROLS: readonly Controls[] = ["full", "compact", "status"];

/** Affichage retenu : `controls` l'emporte sur l'ancienne option `compact`. */
export function controlsOf(config: CardConfig): Controls {
  return config.controls ?? (config.compact ? "compact" : "full");
}

const PANE_KINDS: readonly PaneKind[] = ["lights", "fans", "climate"];

/**
 * Vérifie la configuration écrite en YAML : une erreur claire vaut mieux
 * qu'une carte vide. Home Assistant affiche le message dans une carte d'erreur.
 */
export function validateConfig(config: unknown): CardConfig {
  if (!config || typeof config !== "object" || Array.isArray(config)) throw new Error("Configuration invalide");
  const c = config as Record<string, unknown>;
  for (const key of ["device", "entity", "name"]) {
    if (c[key] !== undefined && typeof c[key] !== "string") throw new Error(`${key} doit être un texte`);
  }
  for (const key of ["hide_name", "hide_ambient", "hide_settings", "compact"]) {
    if (c[key] !== undefined && typeof c[key] !== "boolean") throw new Error(`${key} doit valoir true ou false`);
  }
  if (c.controls !== undefined && !CONTROLS.includes(c.controls as Controls)) {
    throw new Error(`controls doit valoir ${CONTROLS.join(", ")}`);
  }
  const panes = c.hide_panes;
  if (panes !== undefined && !(Array.isArray(panes) && panes.every((kind) => PANE_KINDS.includes(kind as PaneKind)))) {
    throw new Error(`hide_panes doit être une liste parmi ${PANE_KINDS.join(", ")}`);
  }
  return { ...(c as unknown as CardConfig) };
}
