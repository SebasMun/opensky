"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {
  createInvestigation,
  observe,
  enqueue,
  next,
  resolve,
  summary,
  fingerprint,
} = require("../app/investigation/state");
test("stable screen fingerprint regardless of control ordering", () => {
  const a = {
    application: "CeroPapel",
    profile: "Director",
    url: "https://demo.test/",
    title: "Documentos",
    controls: ["Buscar", "Tipo", "Buscar"],
  };
  assert.equal(
    fingerprint(a),
    fingerprint({ ...a, controls: ["Tipo", "Buscar"] }),
  );
});
test("records a verified transition and prevents duplicate queue entries", () => {
  const state = createInvestigation({
    application: "CeroPapel",
    profile: "Director",
  });
  const first = observe(state, {
    url: "https://demo.test/",
    title: "Inicio",
    controls: ["Documentos"],
  });
  const task = enqueue(state, { from: first, label: "Documentos" });
  assert.equal(enqueue(state, { from: first, label: "Documentos" }), task);
  assert.equal(next(state).id, task);
  const second = observe(state, {
    url: "https://demo.test/documentos",
    title: "Documentos",
    controls: ["Buscar", "Tipo"],
  });
  resolve(state, task, { status: "observed", to: second });
  assert.equal(next(state), null);
  assert.deepEqual(summary(state), {
    application: "CeroPapel",
    profile: "Director",
    screens: 2,
    transitions: 1,
    tasks: 1,
    pending: 0,
    observed: 1,
    blocked: 0,
    failed: 0,
    skipped: 0,
  });
  assert.throws(
    () => resolve(state, task, { status: "observed", to: second }),
    /Already resolved/,
  );
});
test("does not misreport failures as successful transitions", () => {
  const state = createInvestigation({
    application: "CeroPapel",
    profile: "Administrador",
  });
  const from = observe(state, { url: "https://demo.test/", title: "Inicio" });
  const task = enqueue(state, { from, label: "Administrar" });
  assert.throws(
    () => resolve(state, task, { status: "observed" }),
    /destination/,
  );
  resolve(state, task, { status: "failed", reason: "Control not found" });
  assert.equal(summary(state).failed, 1);
  assert.equal(summary(state).transitions, 0);
});
