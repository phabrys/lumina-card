// Services Home Assistant qui appliquent un geste de la carte.

export interface ServiceCall {
  domain: string;
  service: string;
  data: Record<string, unknown>;
}

/** Appels qui règlent un groupe à `value` % ; un simple interrupteur est allumé ou éteint. */
export function levelCalls(kind: "lights" | "fans", entities: string[], value: number): ServiceCall[] {
  const prefix = kind === "lights" ? "light." : "fan.";
  const adjustable = entities.filter((id) => id.startsWith(prefix));
  const others = entities.filter((id) => !id.startsWith(prefix));
  if (kind === "lights" && value === 0) {
    return [{ domain: "homeassistant", service: "turn_off", data: { entity_id: entities } }];
  }
  const calls: ServiceCall[] = [];
  if (adjustable.length) {
    calls.push(
      kind === "lights"
        ? { domain: "light", service: "turn_on", data: { entity_id: adjustable, brightness_pct: value } }
        : { domain: "fan", service: "set_percentage", data: { entity_id: adjustable, percentage: value } },
    );
  }
  if (others.length) {
    calls.push({ domain: "homeassistant", service: value === 0 ? "turn_off" : "turn_on", data: { entity_id: others } });
  }
  return calls;
}
