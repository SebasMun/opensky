"use strict";

// Read-only adapter from Opensky's public accessibility map to the
// investigation inventory. Never persist target, native IDs or input values.
const { cleanName } = require("../controls/map");
const { observe, enqueue } = require("./state");
const SAFE_ROLES = new Set([
  "button",
  "link",
  "tab",
  "radio",
  "checkbox",
  "menuitem",
  "switch",
]);
function describeControls(items) {
  if (!Array.isArray(items)) throw Error("Expected accessibility map");
  const result = [];
  for (const item of items.slice(0, 128)) {
    if (!SAFE_ROLES.has(item?.role)) continue;
    const label = cleanName(item.name);
    if (label) result.push({ role: item.role, label });
  }
  return result;
}
function captureObservation(state, { url, title, map, evidence }) {
  const controls = describeControls(map);
  const labels = controls.map(({ role, label }) => role + ": " + label);
  const id = observe(state, { url, title, controls: labels, evidence });
  return { screenId: id, controls };
}
function queueControls(state, screenId, controls, { allow = () => true } = {}) {
  if (!Array.isArray(controls)) throw Error("Expected controls");
  const tasks = [];
  for (const { role, label } of controls) {
    if (!SAFE_ROLES.has(role) || !cleanName(label) || !allow({ role, label }))
      continue;
    // This records a proposed investigation task, not permission to execute it.
    tasks.push(enqueue(state, { from: screenId, label: role + ": " + label }));
  }
  return tasks;
}
module.exports = { describeControls, captureObservation, queueControls };
