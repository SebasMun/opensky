"use strict";

// Coordinates one guarded navigation at a time. No direct mouse/keyboard access.
const { nextInSection, sectionProgress } = require("./sections");
const { resolve } = require("./state");

const UNSAFE =
  /(?:eliminar|borrar|suprimir|delete|remove|enviar|send|firmar|sign|aprobar|approve|rechazar|reject|publicar|publish|guardar|save|pagar|pay|confirmar|confirm|crear|create|descargar|download|exportar|export|subir|upload|adjuntar|attach|cerrar sesi[oó]n|logout)/i;

function parseLabel(label) {
  const match = /^(button|link|tab|menuitem): (.+)$/.exec(label || "");
  if (!match) throw Error("Invalid navigation task");
  return { role: match[1], label: match[2] };
}

// An explicit allowAction decision is mandatory for controls that could mutate data.
async function runSectionStep(
  state,
  section,
  { navigate, inspect, checkpoint, allowAction } = {},
) {
  if (
    typeof navigate !== "function" ||
    typeof inspect !== "function" ||
    typeof checkpoint !== "function"
  )
    throw Error("Missing guarded investigation dependencies");
  const task = nextInSection(state, section);
  if (!task) return { task: null, progress: sectionProgress(state, section) };
  const control = parseLabel(task.label);
  if (
    UNSAFE.test(control.label) &&
    !(
      typeof allowAction === "function" &&
      (await allowAction({ section, task, control }))
    )
  ) {
    resolve(state, task.id, {
      status: "blocked",
      reason:
        "Potentially state-changing action requires explicit authorization",
    });
    await checkpoint(state);
    return {
      task: task.id,
      status: "blocked",
      progress: sectionProgress(state, section),
    };
  }
  let status = "failed",
    reason = null,
    to = null;
  try {
    // The caller must route navigation through replay/runBatch and preserve its guards.
    const result = await navigate({ section, task, control });
    if (result?.unverified || result?.cancelled || result?.paused)
      throw Error("Navigation was not verified by the guarded executor");
    const observation = await inspect({ section, task, control, result });
    if (
      !observation ||
      !observation.screenId ||
      !state.screens[observation.screenId]
    )
      throw Error("Destination was not independently observed");
    to = observation.screenId;
    status = "observed";
  } catch (error) {
    reason = String(error?.message || error).slice(0, 500);
    status =
      /cancel|paused|control|window|authorization|verify|verified|changed/i.test(
        reason,
      )
        ? "blocked"
        : "failed";
  }
  resolve(state, task.id, { status, to, reason });
  await checkpoint(state);
  return {
    task: task.id,
    status,
    to,
    reason,
    progress: sectionProgress(state, section),
  };
}

module.exports = { runSectionStep };
