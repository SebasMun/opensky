"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { guardedNavigation } = require("../app/investigation/desktop");

test("desktop adapter delegates a named click to guarded workflow replay", async () => {
  const target = { window: "window-1", control: "control-1" };
  const item = {
    name: "Documentos por leer",
    role: "link",
    x: 120,
    y: 200,
    w: 40,
    h: 30,
    left: 100,
    top: 185,
    target,
  };
  const guard = {
    signal: { throwIfAborted() {} },
    access: {
      run: async (method) => {
        assert.equal(method, "matches");
        return true;
      },
    },
    map: async () => [item],
    read: async () => ({ frame: true }),
    observe: async function () {
      this.observation = { map: [item] };
    },
    unverified: false,
  };
  let called = false;
  const run = async (steps, resolveStep) => {
    called = true;
    const action = await resolveStep(steps[0], async () => {});
    assert.equal(action.action, "click");
    assert.equal(action.x, 120);
    assert.equal(action.y, 200);
  };
  const navigate = guardedNavigation({ guard, run });
  const result = await navigate({
    control: { role: "link", label: "Documentos por leer" },
  });
  assert.equal(called, true);
  assert.equal(result.unverified, false);
});
test("desktop adapter flags guarded unverified outcomes", async () => {
  const guard = {
    signal: { throwIfAborted() {} },
    access: { run: async () => true },
    read: async () => ({}),
    observe: async function () {
      this.observation = {
        map: [
          {
            name: "Buscar",
            role: "button",
            x: 1,
            y: 1,
            left: 0,
            top: 0,
            w: 2,
            h: 2,
            target: { window: "w", control: "c" },
          },
        ],
      };
    },
    unverified: true,
  };
  const navigate = guardedNavigation({
    guard,
    run: async (steps, resolveStep) => {
      await resolveStep(steps[0], async () => {});
    },
  });
  const result = await navigate({
    control: { role: "button", label: "Buscar" },
  });
  assert.equal(result.unverified, true);
});
