"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {
  createInvestigation,
  observe,
  resolve,
} = require("../app/investigation/state");
const {
  planSection,
  sectionProgress,
  nextInSection,
} = require("../app/investigation/sections");

test("plans a section without acting or duplicating tasks", () => {
  const state = createInvestigation({
    application: "CeroPapel",
    profile: "Director",
  });
  const screenId = observe(state, {
    url: "https://example.test/",
    title: "Documentos",
  });
  const controls = [
    { role: "menuitem", label: "Por leer" },
    { role: "menuitem", label: "Leídos" },
    { role: "textbox", label: "Número de documento" },
    { role: "button", label: "Eliminar" },
  ];
  const options = {
    section: "Documentos",
    screenId,
    controls,
    allow: ({ label }) => label !== "Eliminar",
  };
  assert.equal(planSection(state, options).tasks.length, 2);
  assert.equal(planSection(state, options).tasks.length, 2);
  assert.equal(sectionProgress(state, "Documentos").pending, 2);
  assert.equal(nextInSection(state, "Documentos").label, "menuitem: Por leer");
  assert.equal(state.edges.length, 0);
});
test("blocked and failed tasks do not count as completed exploration", () => {
  const state = createInvestigation({
    application: "CeroPapel",
    profile: "Director",
  });
  const screenId = observe(state, {
    url: "https://example.test/",
    title: "Documentos",
  });
  const planned = planSection(state, {
    section: "Documentos",
    screenId,
    controls: [{ role: "tab", label: "Pendientes" }],
  });
  resolve(state, planned.tasks[0], {
    status: "blocked",
    reason: "Needs confirmation",
  });
  assert.equal(sectionProgress(state, "Documentos").complete, false);
  assert.equal(sectionProgress(state, "Documentos").blocked, 1);
});
