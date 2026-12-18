"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createInvestigation, observe } = require("../app/investigation/state");
const { planSection } = require("../app/investigation/sections");
const { runSectionStep } = require("../app/investigation/runner");

function setup(label = "Documentos por leer") {
  const state = createInvestigation({
    application: "CeroPapel",
    profile: "Prueba",
  });
  const from = observe(state, {
    url: "https://example.invalid/inicio",
    title: "Inicio",
    controls: [label],
  });
  planSection(state, {
    section: "Documentos",
    screenId: from,
    controls: [{ role: "link", label }],
  });
  return state;
}
test("observes a destination only after independent inspection and checkpoints", async () => {
  const state = setup();
  let calls = 0,
    saves = 0;
  const result = await runSectionStep(state, "Documentos", {
    navigate: async ({ control }) => {
      calls++;
      assert.equal(control.label, "Documentos por leer");
      return { ok: true };
    },
    inspect: async () => ({
      screenId: observe(state, {
        url: "https://example.invalid/documentos",
        title: "Documentos",
        controls: ["Buscar"],
      }),
    }),
    checkpoint: async () => {
      saves++;
    },
  });
  assert.equal(result.status, "observed");
  assert.equal(result.progress.complete, true);
  assert.equal(calls, 1);
  assert.equal(saves, 1);
});
test("blocks potentially mutating controls without navigation", async () => {
  const state = setup("Eliminar documento");
  let calls = 0;
  const result = await runSectionStep(state, "Documentos", {
    navigate: async () => {
      calls++;
    },
    inspect: async () => {
      throw Error("Should not inspect");
    },
    checkpoint: async () => {},
  });
  assert.equal(result.status, "blocked");
  assert.equal(result.progress.complete, false);
  assert.equal(calls, 0);
});
test("never treats unverified execution as observed navigation", async () => {
  const state = setup();
  const result = await runSectionStep(state, "Documentos", {
    navigate: async () => ({ unverified: true }),
    inspect: async () => {
      throw Error("Should not inspect");
    },
    checkpoint: async () => {},
  });
  assert.equal(result.status, "blocked");
  assert.equal(result.progress.observed, 0);
});
test("requires a real observed screen, not a successful click alone", async () => {
  const state = setup();
  const result = await runSectionStep(state, "Documentos", {
    navigate: async () => ({ ok: true }),
    inspect: async () => ({ screenId: "not-observed" }),
    checkpoint: async () => {},
  });
  assert.equal(result.status, "failed");
  assert.equal(result.progress.complete, false);
});
