"use strict";

// Checkpoints contain only sanitized investigation metadata, never screen
// captures, typed values, credentials or native accessibility identifiers.
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { summary } = require("./state");

const LIMIT = 16 * 1024 * 1024;
function checkpointPath(directory) {
  return path.join(directory, "checkpoint.json");
}
function validateCheckpoint(state) {
  summary(state);
  if (!Number.isSafeInteger(state.nextSequence) || state.nextSequence < 1)
    throw Error("Invalid sequence");
  if (
    !state.screens ||
    Object.getPrototypeOf(state.screens) !== Object.prototype
  )
    throw Error("Invalid screen index");
  for (const [id, screen] of Object.entries(state.screens)) {
    if (
      !/^[a-f0-9]{64}$/.test(id) ||
      screen.id !== id ||
      typeof screen.url !== "string" ||
      typeof screen.title !== "string" ||
      !Array.isArray(screen.controls)
    )
      throw Error("Invalid screen record");
  }
  for (const item of state.queue) {
    if (
      !state.screens[item.from] ||
      !["pending", "observed", "blocked", "failed", "skipped"].includes(
        item.status,
      )
    )
      throw Error("Invalid queued action");
    if (item.to && !state.screens[item.to]) throw Error("Invalid destination");
    if (item.status === "observed" && !item.to)
      throw Error("Missing destination");
  }
  return state;
}
function saveCheckpoint(directory, state) {
  validateCheckpoint(state);
  const data = JSON.stringify(state, null, 2) + "\n";
  if (Buffer.byteLength(data) > LIMIT)
    throw Error("Checkpoint exceeds size limit");
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const target = checkpointPath(directory);
  const temporary = path.join(directory, ".checkpoint-" + randomUUID());
  try {
    fs.writeFileSync(temporary, data, { flag: "wx", mode: 0o600 });
    fs.renameSync(temporary, target);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
  return target;
}
function loadCheckpoint(directory) {
  const file = checkpointPath(directory);
  if (!fs.existsSync(file)) return null;
  const stat = fs.statSync(file);
  if (!stat.isFile() || stat.size > LIMIT)
    throw Error("Invalid checkpoint size");
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  return validateCheckpoint(data);
}
function continuity(state) {
  const s = summary(validateCheckpoint(state));
  return [
    "# CONTINUIDAD — Investigación",
    "",
    "Aplicación: " + s.application,
    "Perfil: " + s.profile,
    "Pantallas observadas: " + s.screens,
    "Transiciones verificadas: " + s.transitions,
    "Acciones pendientes: " + s.pending,
    "Acciones fallidas: " + s.failed,
    "Acciones bloqueadas: " + s.blocked,
    "",
    "Estado: checkpoint disponible. Los elementos pendientes requieren nueva observación y verificación de foco antes de ejecutar acciones.",
    "No se registran contraseñas, valores de formularios ni identificadores nativos.",
    "",
  ].join("\n");
}
module.exports = {
  checkpointPath,
  saveCheckpoint,
  loadCheckpoint,
  continuity,
  validateCheckpoint,
};
