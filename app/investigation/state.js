"use strict";

// Pure investigation state engine. It never clicks, types, or reads credentials.
// The desktop executor remains responsible for consent, focus and input guards.
const crypto = require("node:crypto");
const STATES = new Set(["pending", "observed", "blocked", "failed", "skipped"]);
const MAX_ITEMS = 20000;
function clean(value, max = 500) {
  if (typeof value !== "string") throw Error("Expected text");
  const text = value.trim();
  if (!text || text.length > max) throw Error("Invalid text");
  return text;
}
function fingerprint({ application, profile, url, title, controls = [] }) {
  const identity = [
    clean(application),
    clean(profile),
    clean(url, 2048),
    clean(title),
  ];
  if (!Array.isArray(controls) || controls.length > 2000)
    throw Error("Invalid controls");
  const labels = [...new Set(controls.map((item) => clean(item, 160)))].sort();
  return crypto
    .createHash("sha256")
    .update(JSON.stringify([...identity, labels]))
    .digest("hex");
}
function createInvestigation({ application, profile }) {
  return {
    version: 1,
    application: clean(application),
    profile: clean(profile),
    screens: {},
    edges: [],
    queue: [],
    events: [],
    nextSequence: 1,
  };
}
function assertState(state) {
  if (
    !state ||
    state.version !== 1 ||
    !state.screens ||
    !Array.isArray(state.queue) ||
    !Array.isArray(state.events) ||
    !Array.isArray(state.edges)
  )
    throw Error("Invalid investigation");
}
function observe(state, input) {
  assertState(state);
  const { url, title, controls = [], evidence } = input;
  const id = fingerprint({
    application: state.application,
    profile: state.profile,
    url,
    title,
    controls,
  });
  const previous = state.screens[id];
  if (!previous && Object.keys(state.screens).length >= MAX_ITEMS)
    throw Error("Screen limit reached");
  const screen = {
    id,
    url: clean(url, 2048),
    title: clean(title),
    controls: [...new Set(controls.map((v) => clean(v, 160)))].sort(),
    status: "observed",
    observations: (previous?.observations || 0) + 1,
    evidence: evidence ? clean(evidence, 1024) : previous?.evidence || null,
  };
  state.screens[id] = screen;
  state.events.push({
    sequence: state.nextSequence++,
    kind: "observe",
    screenId: id,
  });
  return id;
}
function enqueue(state, { from, label, destinationHint = "" }) {
  assertState(state);
  if (!state.screens[from]) throw Error("Unknown origin");
  const name = clean(label, 160);
  const hint = destinationHint ? clean(destinationHint, 500) : "";
  const key = crypto
    .createHash("sha256")
    .update(JSON.stringify([from, name, hint]))
    .digest("hex");
  const prior = state.queue.find((item) => item.id === key);
  if (prior) return prior.id;
  if (state.queue.length >= MAX_ITEMS) throw Error("Queue limit reached");
  state.queue.push({
    id: key,
    from,
    label: name,
    destinationHint: hint,
    status: "pending",
    attempts: 0,
    to: null,
    reason: null,
  });
  state.events.push({
    sequence: state.nextSequence++,
    kind: "enqueue",
    itemId: key,
  });
  return key;
}
function next(state) {
  assertState(state);
  return state.queue.find((item) => item.status === "pending") || null;
}
function resolve(state, id, { status, to = null, reason = null }) {
  assertState(state);
  if (!STATES.has(status) || status === "pending")
    throw Error("Invalid resolution");
  const item = state.queue.find((entry) => entry.id === id);
  if (!item) throw Error("Unknown item");
  if (item.status !== "pending") throw Error("Already resolved");
  if (to !== null && !state.screens[to]) throw Error("Unknown destination");
  if (status === "observed" && !to)
    throw Error("Observed navigation needs destination");
  if (status !== "observed" && to)
    throw Error("Only observed navigation has destination");
  item.status = status;
  item.to = to;
  item.reason = reason ? clean(reason, 500) : null;
  item.attempts += 1;
  if (to)
    state.edges.push({ from: item.from, to, label: item.label, itemId: id });
  state.events.push({
    sequence: state.nextSequence++,
    kind: "resolve",
    itemId: id,
    status,
  });
  return item;
}
function summary(state) {
  assertState(state);
  const counts = Object.fromEntries(
    [...STATES].map((status) => [
      status,
      state.queue.filter((item) => item.status === status).length,
    ]),
  );
  return {
    application: state.application,
    profile: state.profile,
    screens: Object.keys(state.screens).length,
    transitions: state.edges.length,
    tasks: state.queue.length,
    ...counts,
  };
}
module.exports = {
  fingerprint,
  createInvestigation,
  observe,
  enqueue,
  next,
  resolve,
  summary,
};
