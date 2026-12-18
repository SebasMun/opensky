"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { openInvestigationBrowser, inspectPage } = require("../app/investigation/browser");

test("read-only browser observation inventories form controls without values", async () => {
  const session = await openInvestigationBrowser();
  try {
    await session.page.setContent(
      '<title>Laboratorio</title><h1>Formulario de prueba</h1>' +
      '<form><label>RUT <input name="rut" required value="PRIVATE"></label>' +
      '<label>Fecha <input type="date" name="fecha"></label>' +
      '<label>Unidad <select><option>DAF</option><option>DIDECO</option></select></label>' +
      '<button type="button">Buscar</button></form>'
    );
    const result = await inspectPage(session.page);
    assert.equal(result.title, "Laboratorio");
    assert.equal(result.url, "about:blank");
    assert.equal(result.forms.length, 1);
    assert.equal(result.forms[0].fieldCount, 3);
    assert.deepEqual(result.controls.map((control) => control.label), [
      "RUT", "Fecha", "Unidad", "Buscar",
    ]);
    assert.deepEqual(result.controls.map((control) => control.type), [
      "text", "date", "select", "button",
    ]);
    assert.equal(result.controls[0].required, true);
    assert.equal(result.controls[2].optionCount, 2);
    assert.equal(result.evidence, null);
    assert.equal(JSON.stringify(result).includes("PRIVATE"), false);
  } finally {
    await session.close();
  }
});
