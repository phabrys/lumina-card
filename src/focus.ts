// Focus du clavier, gardé d'un redessin de la carte à l'autre.

/**
 * Sélecteur qui retrouve un élément après un redessin, par ses attributs data-*
 * et son rôle : le focus du clavier ne se perd pas à chaque mise à jour.
 */
export function focusSelector(element: Element | null): string | undefined {
  if (!element?.attributes) return undefined;
  const attrs = [...element.attributes]
    .filter((attr) => attr.name.startsWith("data-") || attr.name === "role")
    .map((attr) => `[${attr.name}="${CSS.escape(attr.value)}"]`);
  return attrs.length ? element.tagName.toLowerCase() + attrs.join("") : undefined;
}

/** Après ouverture ou fermeture des réglages, le focus passe au bouton qui fait l'inverse. */
const FOCUS_FALLBACK: Record<string, string> = {
  settings: '[data-action="close"]',
  close: '[data-action="settings"]',
};

/** Rend le focus à l'élément équivalent après un redessin. */
export function restoreFocus(root: ShadowRoot, selector: string, action: string | undefined): void {
  let target = root.querySelector<HTMLElement>(selector);
  if (!target && action && FOCUS_FALLBACK[action]) target = root.querySelector<HTMLElement>(FOCUS_FALLBACK[action]);
  // Bouton − / + désactivé en butée : le focus reste dans le même réglage
  if (target && (target as HTMLButtonElement).disabled) {
    target = target.parentElement?.querySelector<HTMLElement>("button:not(:disabled)") ?? null;
  }
  target?.focus({ preventScroll: true });
}
