"use strict";

// Read-only Playwright observation adapter. Never collect field values,
// cookies, authorization headers, page HTML, or hidden input contents.
const fs = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require("playwright");

function safeName(value) {
  return String(value || "screen")
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 70) || "screen";
}

async function openInvestigationBrowser({ headless = true } = {}) {
  const browser = await chromium.launch({ headless });
  const context = await browser.newContext({ acceptDownloads: false });
  const page = await context.newPage();
  return {
    browser,
    context,
    page,
    async close() {
      await browser.close();
    },
  };
}

async function inspectPage(page, { evidenceDirectory, screenshotName = "screen" } = {}) {
  if (!page || typeof page.evaluate !== "function") {
    throw new TypeError("Expected a Playwright Page");
  }
  const url = page.url();
  const title = await page.title();
  const structure = await page.evaluate(() => {
    const trim = (value) => String(value || "").replace(/\s+/g, " ").trim().slice(0, 180);
    const visible = (element) => {
      const style = getComputedStyle(element);
      const bounds = element.getBoundingClientRect();
      return style.display !== "none" && style.visibility !== "hidden" &&
        bounds.width > 0 && bounds.height > 0;
    };
    const labelFor = (element) => {
      const labels = element.labels ? Array.from(element.labels).map((item) => {
        const copy = item.cloneNode(true);
        copy.querySelectorAll("input,select,textarea,option,button").forEach((child) => child.remove());
        return copy.textContent;
      }) : [];
      return trim(element.getAttribute("aria-label") ||
        labels.join(" ") ||
        element.getAttribute("placeholder") ||
        element.getAttribute("title") ||
        (element.tagName === "BUTTON" || element.tagName === "A" ? element.textContent : "") ||
        element.getAttribute("name"));
    };
    const elements = Array.from(document.querySelectorAll(
      "input,select,textarea,button,a,[role='button'],[role='link'],[role='tab'],[role='menuitem'],[role='checkbox'],[role='radio'],[role='switch']"
    )).filter(visible).slice(0, 2000);
    const controls = elements.map((element) => {
      const tag = element.tagName.toLowerCase();
      const role = element.getAttribute("role") || (
        tag === "input" ? "input" : tag === "a" ? "link" : tag
      );
      const type = tag === "input" ? (element.getAttribute("type") || "text").toLowerCase() : tag;
      const optionCount = tag === "select" ? element.options.length : undefined;
      return {
        role: trim(role),
        type: trim(type),
        label: labelFor(element),
        required: Boolean(element.required || element.getAttribute("aria-required") === "true"),
        disabled: Boolean(element.disabled || element.getAttribute("aria-disabled") === "true"),
        optionCount,
      };
    });
    const forms = Array.from(document.forms).slice(0, 200).map((form, index) => ({
      index,
      fieldCount: form.querySelectorAll("input,select,textarea").length,
      method: trim(form.getAttribute("method") || "get").toUpperCase(),
    }));
    return {
      controls,
      forms,
      headings: Array.from(document.querySelectorAll("h1,h2,h3")).filter(visible)
        .slice(0, 100).map((element) => ({
          level: element.tagName.toLowerCase(),
          text: trim(element.textContent),
        })),
      truncated: elements.length === 2000,
    };
  });
  let evidence = null;
  if (evidenceDirectory) {
    await fs.mkdir(evidenceDirectory, { recursive: true, mode: 0o700 });
    const filename = safeName(screenshotName) + ".png";
    const destination = path.join(evidenceDirectory, filename);
    await page.screenshot({ path: destination, fullPage: true, animations: "disabled" });
    evidence = destination;
  }
  return { url, title, ...structure, evidence };
}

module.exports = { openInvestigationBrowser, inspectPage };
