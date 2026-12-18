"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { summary } = require("./state");
const { continuity, validateCheckpoint } = require("./checkpoint");

function exportReport(directory, state) {
  validateCheckpoint(state);
  const stats = summary(state);
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const report = {
    schema: 1,
    summary: stats,
    screens: Object.values(state.screens).map(
      ({ id, url, title, controls, evidence, observations }) => ({
        id,
        url,
        title,
        controls,
        evidence,
        observations,
      }),
    ),
    transitions: state.edges,
    tasks: state.queue.map(
      ({ id, from, label, status, to, reason, attempts }) => ({
        id,
        from,
        label,
        status,
        to,
        reason,
        attempts,
      }),
    ),
  };
  fs.writeFileSync(
    path.join(directory, "inventario.json"),
    JSON.stringify(report, null, 2) + "\n",
    { mode: 0o600 },
  );
  fs.writeFileSync(path.join(directory, "CONTINUIDAD.md"), continuity(state), {
    mode: 0o600,
  });
  const csv = ["pantalla_id,url,titulo,controles,observaciones"];
  const cell = (value) =>
    '"' +
    String(value ?? "")
      .replaceAll('"', '""')
      .replace(/[\r\n]+/g, " ") +
    '"';
  for (const screen of report.screens) {
    csv.push(
      [
        screen.id,
        screen.url,
        screen.title,
        screen.controls.length,
        screen.observations,
      ]
        .map(cell)
        .join(","),
    );
  }
  fs.writeFileSync(
    path.join(directory, "pantallas.csv"),
    csv.join("\n") + "\n",
    { mode: 0o600 },
  );
  return {
    directory,
    files: ["inventario.json", "CONTINUIDAD.md", "pantallas.csv"],
    summary: stats,
  };
}
module.exports = { exportReport };
