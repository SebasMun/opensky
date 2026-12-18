"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createInvestigation, summary } = require("../app/investigation/state");
const {
  captureObservation,
  queueControls,
} = require("../app/investigation/observer");
test("read-only adapter ignores secrets and native target references", () => {
  const state = createInvestigation({
    application: "CeroPapel",
    profile: "Director",
  });
  const map = [
    {
      role: "button",
      name: "Buscar",
      target: { window: "PRIVATE", control: { id: "NATIVE" } },
    },
    { role: "button", name: "password", target: { window: "SECRET" } },
    { role: "textbox", name: "RUT", value: "PRIVATE DATA" },
    { role: "tab", name: "Documentos" },
  ];
  const { screenId, controls } = captureObservation(state, {
    url: "https://example.test/",
    title: "Inicio",
    map,
  });
  assert.deepEqual(controls, [
    { role: "button", label: "Buscar" },
    { role: "tab", label: "Documentos" },
  ]);
  assert.equal(queueControls(state, screenId, controls).length, 2);
  assert.equal(queueControls(state, screenId, controls).length, 2);
  assert.equal(summary(state).tasks, 2);
  const saved = JSON.stringify(state);
  assert.doesNotMatch(saved, /PRIVATE|NATIVE|SECRET|RUT/);
});
