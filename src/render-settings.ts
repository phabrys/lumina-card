// Rendu des réglages : onglets et lignes, sans état.

import { esc } from "./dom.js";
import { formatDuration, formatValue } from "./format.js";
import { numberRange } from "./hass.js";
import { svg } from "./icons.js";
import type { RenderContext } from "./render.js";
import type { SettingRow, SettingTab } from "./settings.js";
import type { RoomView } from "./view-types.js";

export function renderSettings(ctx: RenderContext, view: RoomView, tabs: SettingTab[], current: SettingTab): string {
  const t = ctx.t;
  const nav = `<div class="tabs" role="tablist">${tabs
    .map(
      (tab) =>
        `<button class="tab" role="tab" id="tab-${tab.id}" data-action="tab" data-tab="${tab.id}"
          aria-selected="${tab.id === current.id}" aria-controls="tabpanel" tabindex="${tab.id === current.id ? 0 : -1}"
          title="${esc(tab.label)}" aria-label="${esc(tab.label)}">${svg(tab.icon)}<span>${esc(tab.label)}</span></button>`,
    )
    .join("")}</div>`;
  const rows = current.rows.map((row) => renderRow(ctx, row)).join("");

  return `
    <div class="card tone-calm">
      <header class="head">
        <button class="icon-btn" data-action="close" title="${esc(t("back"))}" aria-label="${esc(t("back"))}">${svg("back")}</button>
        <div class="name">${esc(t("settings"))}<span class="subtitle">${esc(view.name)}</span></div>
      </header>
      ${nav}
      <div class="rows" role="tabpanel" id="tabpanel" aria-labelledby="tab-${current.id}">${rows}</div>
    </div>`;
}

function renderRow(ctx: RenderContext, row: SettingRow): string {
  const { t } = ctx;
  const { language } = ctx;
  const state = ctx.state(row.entity);
  const help = (state && row.optionHelp?.[state.state]) ?? row.help;
  const text = `<div class="row-text"><div class="row-label">${esc(row.label)}</div>${
    help ? `<div class="row-help">${esc(help)}</div>` : ""
  }</div>`;
  // Juste après un redémarrage de Lumina, un réglage peut être inconnu
  if (!state || state.state === "unavailable" || state.state === "unknown") {
    return `<div class="row">${text}<span class="hint">—</span></div>`;
  }

  if (row.kind === "switch") {
    const on = state.state === "on";
    return `<div class="row">${text}<button class="switch" role="switch" aria-checked="${on}"
      data-action="switch" data-entity="${esc(row.entity)}" aria-label="${esc(row.label)}"></button></div>`;
  }

  if (row.kind === "time") {
    const value = state.state.slice(0, 5);
    return `<div class="row">${text}<input class="time-input" type="time" value="${esc(value)}"
      data-action="time" data-entity="${esc(row.entity)}" aria-label="${esc(row.label)}"></div>`;
  }

  if (row.kind === "select") {
    const options: string[] = state.attributes.options ?? [];
    const buttons = options
      .map((option) => {
        const label = row.options?.[option] ?? option;
        return `<button data-action="select" data-entity="${esc(row.entity)}" data-option="${esc(option)}"
          aria-pressed="${state.state === option}">${esc(label)}</button>`;
      })
      .join("");
    return `<div class="row stacked">${text}<div class="segmented" role="group" aria-label="${esc(row.label)}">${buttons}</div></div>`;
  }

  // Réglage numérique
  const { min, max, step } = numberRange(state);
  const pending = ctx.numbers.get(row.entity);
  const value = pending ?? Number(state.state);
  const unit = state.attributes.unit_of_measurement;
  // Durée lisible en gros, valeur brute en infobulle
  const duration = formatDuration(value, unit, t);
  const raw = `${formatValue(value, step, language)}${unit ? ` ${unit}` : ""}`;
  return `<div class="row">${text}
    <div class="stepper" role="group" aria-label="${esc(row.label)}">
      <button data-action="step" data-dir="-1" data-entity="${esc(row.entity)}" ${value <= min ? "disabled" : ""}
        aria-label="${esc(t("step_down", { name: row.label }))}">${svg("minus")}</button>
      <button class="stepper-value ${pending !== undefined ? "pending" : ""}" data-action="more-info" data-entity="${esc(row.entity)}"
        ${duration ? `title="${esc(raw)}"` : ""} aria-label="${esc(`${row.label} : ${duration ?? raw}`)}">
        <span>${esc(duration ?? raw).replace(/ /g, "&nbsp;")}</span>
      </button>
      <button data-action="step" data-dir="1" data-entity="${esc(row.entity)}" ${value >= max ? "disabled" : ""}
        aria-label="${esc(t("step_up", { name: row.label }))}">${svg("plus")}</button>
    </div></div>`;
}
