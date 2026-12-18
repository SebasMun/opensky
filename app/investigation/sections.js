"use strict";

// Section-level investigation planner. Planning is read-only: the caller must
// separately authorize and verify every desktop action before resolving it.
const { enqueue, next, summary } = require("./state");
const { cleanName } = require("../controls/map");

const MAX_SECTION_CONTROLS = 2000;
function sectionKey(value) {
  if (typeof value !== "string" || !value.trim() || value.length > 160)
    throw Error("Invalid section");
  return value.trim().replace(/\s+/g, " ");
}
function planSection(
  state,
  { section, screenId, controls, allow = () => true },
) {
  const name = sectionKey(section);
  if (!state.screens?.[screenId]) throw Error("Unknown screen");
  if (!Array.isArray(controls) || controls.length > MAX_SECTION_CONTROLS)
    throw Error("Invalid section controls");
  const planned = [];
  const ignored = [];
  for (const control of controls) {
    const role = control?.role;
    const label = cleanName(control?.label);
    if (!label || !["button", "link", "tab", "menuitem"].includes(role)) {
      ignored.push({
        role: typeof role === "string" ? role : "unknown",
        reason: "not_navigable",
      });
      continue;
    }
    if (!allow({ section: name, role, label })) {
      ignored.push({ role, label, reason: "not_authorized" });
      continue;
    }
    planned.push(
      enqueue(state, {
        from: screenId,
        label: role + ": " + label,
        destinationHint: "section:" + name,
      }),
    );
  }
  return { section: name, screenId, tasks: [...new Set(planned)], ignored };
}
function sectionProgress(state, section) {
  const hint = "section:" + sectionKey(section);
  const items = state.queue.filter((item) => item.destinationHint === hint);
  const counts = Object.fromEntries(
    ["pending", "observed", "blocked", "failed", "skipped"].map((status) => [
      status,
      items.filter((item) => item.status === status).length,
    ]),
  );
  return {
    section: sectionKey(section),
    total: items.length,
    ...counts,
    complete:
      items.length > 0 &&
      counts.pending === 0 &&
      counts.failed === 0 &&
      counts.blocked === 0,
  };
}
function nextInSection(state, section) {
  const hint = "section:" + sectionKey(section);
  return (
    state.queue.find(
      (item) => item.destinationHint === hint && item.status === "pending",
    ) || null
  );
}
module.exports = { planSection, sectionProgress, nextInSection };
