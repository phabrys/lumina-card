// Envois différés : une minuterie par clé, relancée à chaque nouveau geste.

export class KeyedTimers {
  private _ids = new Map<string, number>();

  /** Lance `action` dans `delay` ms ; remplace la minuterie de même clé. */
  start(key: string, delay: number, action: () => void): void {
    window.clearTimeout(this._ids.get(key));
    this._ids.set(key, window.setTimeout(action, delay));
  }

  cancel(key: string): void {
    window.clearTimeout(this._ids.get(key));
  }
}
