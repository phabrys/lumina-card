// Modèle d'affichage : ce que la carte montre d'une pièce, et ce que ses
// parties se transmettent pour le calculer.

import type { PaneKind } from "./config.js";
import type { Hass, NumberRange } from "./hass.js";
import type { Translate } from "./i18n.js";
import type { IconName } from "./icons.js";
import type { RoomEntities, RoomStateAttributes } from "./room.js";

export type Tone = "calm" | "occupied" | "manual" | "night" | "countdown" | "alert";

export interface NowLine {
  text: string;
  icon: IconName;
  tone: Tone;
  action?: { kind: "resume" | "enable" | "wake"; label: string };
}

export type AutoState = "auto" | "manual" | "paused";

export interface Setpoint extends NumberRange {
  value: number;
}

export interface Pane {
  kind: PaneKind;
  title: string;
  entities: string[];
  on: boolean;
  /** Niveau 0–100 (luminosité moyenne ou vitesse), null si non réglable. */
  level: number | null;
  /** Pas du curseur : 1 pour la lumière, palier de vitesse du ventilateur. */
  step: number;
  value: string;
  /** Précision après le titre : teinte de la lumière (« 2 700 K »). */
  detail?: string;
  hint: string;
  auto: AutoState;
  autoEntity?: string;
  /** Durée d'un tour d'hélice (s) quand le ventilateur tourne. */
  spin?: number;
  /** Clim : mode en cours (teinte du panneau) et consigne réglable. */
  mode?: string;
  setpoint?: Setpoint;
}

export interface AmbientItem {
  icon: IconName;
  /** Capteur dont la fiche s'ouvre au toucher. */
  entity: string;
  value: string;
  detail?: string;
  title?: string;
}

export interface RoomView {
  status: "ok" | "missing" | "unavailable";
  name: string;
  night: boolean;
  /** Soirée : lumières plus douces, règles du jour pour le reste (Lumina 0.13). */
  evening: boolean;
  forcedNight: boolean;
  /** Pièce en sommeil (Lumina 0.10). */
  sleeping: boolean;
  now: NowLine;
  /** Notes par ordre d'importance ; la carte n'en montre que deux d'emblée. */
  notes: string[];
  /** Notes de pause à réactiver : l'automatisme de chacune, par texte de note. */
  enables: Record<string, string>;
  /** Dernière action de Lumina, avec son heure (Lumina 0.21). */
  last: string | null;
  panes: Pane[];
  ambient: AmbientItem[];
  /** Vrai si un compte à rebours est affiché (rafraîchissement chaque seconde). */
  ticking: boolean;
  entities: RoomEntities;
}

export interface Pending {
  lights?: number;
  fans?: number;
  /** Consigne de la clim en cours de réglage. */
  climate?: number;
}

/** Ce que les parties de l'affichage d'une pièce partagent. */
export interface ViewContext {
  hass: Hass;
  room: RoomEntities;
  /** Attributs du capteur d'état de la pièce. */
  a: RoomStateAttributes;
  t: Translate;
  language: string;
  now: Date;
  night: boolean;
  /** Réglages de nuit : la nuit, ou en sommeil (sieste comprise). */
  nightRules: boolean;
  sleeping: boolean;
  occupied: boolean;
  /** Ventilateurs et clim ne s'arrêtent pas : un dormeur peut échapper au détecteur. */
  presumed: boolean;
  /** Contrôles manuels « jusqu'au réveil » (Lumina 0.10) plutôt que « jusqu'au matin ». */
  wake: boolean;
  clock: (date: Date) => string;
  countdown: (date: Date) => string;
}

/** Groupe d'appareils présent dans la pièce : lumières, ventilateurs ou clims. */
export interface GroupState {
  kind: PaneKind;
  ids: string[];
  auto: AutoState;
  autoEntity?: string;
  /** Fin du contrôle manuel, s'il y en a un. */
  until: Date | null;
  /** Nom du groupe dans une phrase (« lumière »). */
  word: string;
  /** Contrôle manuel tenu jusqu'au réveil (ou jusqu'au matin). */
  morning: boolean;
  /** Tenu tant que la pièce reste occupée : son échéance n'est qu'une limite technique. */
  untilVacant: boolean;
}

/** Échéance en pièce vide (extinction, action sur la clim) et sa phrase. */
export interface Scheduled {
  at: Date;
  text: (countdown: string) => string;
}

/** Phrase principale de la carte et notes qui l'accompagnent. */
export interface NowState {
  line: NowLine;
  notes: string[];
  /** Vrai si un compte à rebours est affiché. */
  ticking: boolean;
}
