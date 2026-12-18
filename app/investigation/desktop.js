"use strict";

// Reuses OpenSky's guarded workflow resolver and desktop executor.
// The caller must supply the SAME guard and runBatch wrapper used by workflows.
const { replay } = require("../workflows");

function guardedNavigation({ guard, run }) {
  if (!guard || typeof run !== "function")
    throw Error("Missing desktop executor");
  return async ({ control }) => {
    if (
      !control ||
      !["button", "link", "tab", "menuitem"].includes(control.role) ||
      typeof control.label !== "string" ||
      !control.label.trim()
    )
      throw Error("Invalid navigation control");
    // A named click is resolved against a fresh accessibility map immediately
    // before execution; replay validates unique matching and window identity.
    const outcome = await replay([{ action: "click", text: control.label }], {
      guard,
      run,
    });
    return {
      outcome,
      unverified: !!guard.unverified || outcome !== "Workflow complete",
    };
  };
}

module.exports = { guardedNavigation };
