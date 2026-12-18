"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createInvestigation, observe } = require("../app/investigation/state");
const { exportReport } = require("../app/investigation/report");
test("exports evidence inventory and continuity without claiming unseen screens", (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "opensky-report-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const state = createInvestigation({
    application: "CeroPapel",
    profile: "Director",
  });
  observe(state, {
    url: "https://example.test/",
    title: "Inicio",
    controls: ["button: Buscar"],
  });
  const result = exportReport(directory, state);
  assert.deepEqual(result.files, [
    "inventario.json",
    "CONTINUIDAD.md",
    "pantallas.csv",
  ]);
  const inventory = JSON.parse(
    fs.readFileSync(path.join(directory, "inventario.json"), "utf8"),
  );
  assert.equal(inventory.summary.screens, 1);
  assert.equal(inventory.summary.transitions, 0);
  assert.match(
    fs.readFileSync(path.join(directory, "CONTINUIDAD.md"), "utf8"),
    /Pantallas observadas: 1/,
  );
});
