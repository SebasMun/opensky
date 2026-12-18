"use strict";

// Opt-in DEMO-only unattended browser survey. Never fills or submits forms.
// Usage: node app/investigation/night.js --url https://DEMO --minutes 360
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { createInvestigation, observe, enqueue, resolve, summary } = require("./state");
const { saveCheckpoint, loadCheckpoint, continuity } = require("./checkpoint");
const { inspectPage } = require("./browser");
const { loadVault, promptHidden } = require("./vault");

const forbidden = /(?:eliminar|borrar|suprimir|delete|remove|enviar|send|firmar|sign|aprobar|approve|rechazar|reject|publicar|publish|guardar|save|pagar|pay|confirmar|confirm|crear|create|descargar|download|exportar|export|subir|upload|adjuntar|attach|logout|cerrar sesi[oó]n|nuevo|new|editar|edit|agregar|add|actualizar|update|imprimir|print|generar|generate|procesar|process)/i;
const security = /(?:your connection is not private|tu conexi[oó]n no es privada|privacy error|net::err_cert|la conexi[oó]n no es privada)/i;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const args = process.argv.slice(2);
function arg(name, fallback) {
  const index = args.indexOf("--" + name);
  return index < 0 ? fallback : args[index + 1];
}
function isSafeUrl(value, origin) {
  try {
    const u = new URL(value);
    return u.protocol === "https:" && u.origin === origin && !u.username && !u.password;
  } catch {
    return false;
  }
}
function navigation(control) {
  if (!["link", "tab", "menuitem"].includes(control.role) || !control.label || forbidden.test(control.label)) return false;
  return true;
}
async function main() {
  const startUrl = arg("url");
  if (!startUrl || !/^https:\/\//i.test(startUrl) || !/demo/i.test(new URL(startUrl).hostname))
    throw Error("Only an explicit HTTPS DEMO hostname is permitted (--url)");
  const origin = new URL(startUrl).origin;
  const minutes = Math.max(1, Math.min(720, Number(arg("minutes", "360")) || 360));
  const deadline = Date.now() + minutes * 60000;
  const directory = path.resolve(arg("output", path.join(process.cwd(), "investigation-demo")));
  const profile = arg("profile", "demo");
  const state = loadCheckpoint(directory) || createInvestigation({ application: "CeroPapel DEMO", profile });
  if (state.application !== "CeroPapel DEMO" || state.profile !== profile) throw Error("Checkpoint belongs to another environment/profile");
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const evidenceDirectory = path.join(directory, "screenshots");
  const logFile = path.join(directory, "events.jsonl");
  const log = (event) => fs.appendFileSync(logFile, JSON.stringify({ at: new Date().toISOString(), ...event }) + "\n", { mode: 0o600 });
  const vaultPath = arg("vault");
  const credentials = vaultPath ? loadVault(path.resolve(vaultPath), await promptHidden("Vault passphrase: ")) : null;
  const browser = await chromium.launch({ headless: true });
  const storage = arg("storage");
  const context = await browser.newContext({
    acceptDownloads: false,
    ...(storage ? { storageState: path.resolve(storage) } : {}),
    ignoreHTTPSErrors: false,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  
  let stopped = false;
  const persist = () => {
    saveCheckpoint(directory, state);
    fs.writeFileSync(path.join(directory, "CONTINUIDAD.md"), continuity(state), { mode: 0o600 });
    fs.writeFileSync(path.join(directory, "summary.json"), JSON.stringify(summary(state), null, 2) + "\n", { mode: 0o600 });
  };
  let loginAttempts = 0;
  async function checkEntry(redirects = 0) {
    if (redirects > 5) throw Error("Session recovery loop; manual intervention required");
    if (!isSafeUrl(page.url(), origin)) throw Error("Unexpected origin or insecure URL");
    const body = await page.locator("body").innerText({ timeout: 5000 }).catch(() => "");
    const title = await page.title();
    const excerpt = (title + " " + body.slice(0, 2000));
    if (security.test(excerpt)) throw Error("Security warning; manual intervention required");
    if (/su sesi[oó]n ha expirado/i.test(excerpt)) {
      log({ event: "session_expired", url: page.url() });
      const continueButton = page.getByRole("button", { name: "Continuar", exact: true });
      if (await continueButton.count() !== 1) throw Error("Session expired; Continue button ambiguous");
      await continueButton.click({ timeout: 8000 });
      await page.waitForLoadState("domcontentloaded").catch(() => {});
      return checkEntry(redirects + 1);
    }
    const password = page.locator('input[type="password"]');
    if (await password.count()) {
      log({ event: "login_required" });
      if (!credentials) throw Error("Login required: encrypted vault not configured");
      if (loginAttempts >= 3) throw Error("Login recovery limit reached");
      loginAttempts++;
      const username = page.locator('input:not([type="hidden"]):not([type="password"])').filter({ visible: true }).first();
      if (await password.count() !== 1 || await username.count() !== 1)
        throw Error("Login form ambiguous; manual intervention required");
      await username.fill(credentials.username);
      await password.fill(credentials.password);
      const submit = page.getByRole("button", { name: /^(ingresar|iniciar sesi[oó]n|acceder)$/i });
      if (await submit.count() !== 1) throw Error("Login submit ambiguous");
      await submit.click({ timeout: 8000 });
      await page.waitForLoadState("domcontentloaded").catch(() => {});
      await wait(500);
      log({ event: "login_attempt", attempt: loginAttempts });
      return checkEntry(redirects + 1);
    }
  }
  async function inspect() {
    await checkEntry();
    const index = Object.keys(state.screens).length + 1;
    const result = await inspectPage(page, { evidenceDirectory, screenshotName: "screen-" + String(index).padStart(5, "0") });
    if (!isSafeUrl(result.url, origin)) throw Error("Unexpected origin or insecure URL");

    const controls = result.controls.map((c) => [c.role, c.type, c.label, c.required ? "required" : ""].join(": ").slice(0, 160));
    const id = observe(state, { url: result.url, title: result.title || "Sin título", controls, evidence: path.relative(directory, result.evidence) });
    const record = { screenId: id, url: result.url, title: result.title, forms: result.forms, headings: result.headings, controls: result.controls, truncated: result.truncated, evidence: path.relative(directory, result.evidence) };
    fs.writeFileSync(path.join(directory, "screen-" + id + ".json"), JSON.stringify(record, null, 2), { mode: 0o600 });
    for (const control of result.controls.filter(navigation)) enqueue(state, { from: id, label: control.role + ": " + control.label });
    persist();
    log({ event: "observe", id, url: result.url, controls: result.controls.length });
    return id;
  }
  try {
    page.on("dialog", (dialog) => { log({ event: "dialog", type: dialog.type() }); dialog.dismiss().catch(() => {}); });
    await page.goto(startUrl, { waitUntil: "domcontentloaded", timeout: 30000 });
    await inspect();
    let actions = 0;
    while (Date.now() < deadline && actions < 3000 && !stopped) {
      const task = state.queue.find((item) => item.status === "pending");
      if (!task) break;
      actions++;
      try {
        const from = state.screens[task.from];
        if (!isSafeUrl(from.url, origin)) throw Error("Origin mismatch");
        if (page.url() !== from.url) await page.goto(from.url, { waitUntil: "domcontentloaded", timeout: 20000 });
        await checkEntry();
        const current = await inspectPage(page);
        const currentControls = current.controls.map((c) => [c.role, c.type, c.label, c.required ? "required" : ""].join(": ").slice(0, 160));
        const currentId = require("./state").fingerprint({ application: state.application, profile: state.profile, url: current.url, title: current.title || "Sin título", controls: currentControls });
        if (currentId !== task.from) throw Error("Origin screen changed; cannot safely replay");
        const match = /^(link|tab|menuitem): (.+)$/.exec(task.label);
        if (!match || forbidden.test(match[2])) throw Error("Unsafe control");
        const locator = page.getByRole(match[1], { name: match[2], exact: true });
        if (await locator.count() !== 1 || !(await locator.isVisible()) || !(await locator.isEnabled())) throw Error("Control not unique, visible and enabled");
        const href = await locator.getAttribute("href");
        if (href && !isSafeUrl(new URL(href, page.url()).href, origin)) throw Error("Link leaves DEMO origin");
        await locator.click({ timeout: 8000, noWaitAfter: true });
        await wait(500);
        const destination = await inspect();
        if (destination === task.from) throw Error("No independently verified change");
        resolve(state, task.id, { status: "observed", to: destination });
        log({ event: "transition", from: task.from, to: destination, label: task.label });
      } catch (error) {
        const reason = String(error.message || error).slice(0, 500);
        resolve(state, task.id, { status: "blocked", reason });
        log({ event: "blocked", task: task.id, reason });
        if (/security|certificate|net::err_cert|login|authentication/i.test(reason)) stopped = true;
      }
      persist();
    }
  } catch (error) {
    log({ event: "stopped", reason: String(error.message || error).slice(0, 500) });
    throw error;
  } finally {
    persist();
    await browser.close();
    log({ event: "finished", stopped, summary: summary(state) });
  }
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; });
