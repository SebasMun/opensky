"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  createInvestigation,
  observe,
  enqueue,
  resolve,
} = require("../app/investigation/state");
const {
  saveCheckpoint,
  loadCheckpoint,
  continuity,
} = require("../app/investigation/checkpoint");

test("checkpoint survives restart without inventing completed navigation", (t) => {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), "opensky-investigation-"),
  );
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const state = createInvestigation({
    application: "CeroPapel",
    profile: "Director",
  });
  const screen = observe(state, {
    url: "https://example.test/",
    title: "Inicio",
    controls: ["Documentos"],
  });
  const item = enqueue(state, { from: screen, label: "Documentos" });
  saveCheckpoint(directory, state);
  const restored = loadCheckpoint(directory);
  assert.equal(restored.queue[0].id, item);
  assert.equal(restored.queue[0].status, "pending");
  assert.match(continuity(restored), /Acciones pendientes: 1/);
  resolve(restored, item, {
    status: "blocked",
    reason: "Requires user confirmation",
  });
  saveCheckpoint(directory, restored);
  assert.equal(loadCheckpoint(directory).queue[0].status, "blocked");
});

test("rejects corrupt checkpoints and never replaces a valid one with invalid state", (t) => {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), "opensky-investigation-"),
  );
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const state = createInvestigation({ application: "Demo", profile: "Test" });
  saveCheckpoint(directory, state);
  assert.throws(
    () => saveCheckpoint(directory, { ...state, nextSequence: -1 }),
    /sequence/,
  );
  assert.deepEqual(loadCheckpoint(directory), state);
  fs.writeFileSync(path.join(directory, "checkpoint.json"), '{"version":1}');
  assert.throws(() => loadCheckpoint(directory), /Invalid investigation/);
});
