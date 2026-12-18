"use strict";
const path = require("node:path");
const { saveVault, promptHidden } = require("./vault");
(async () => {
  const target = path.resolve(process.argv[2] || "investigation-demo/credentials.enc");
  const username = await promptHidden("DEMO username: ");
  const password = await promptHidden("DEMO password: ");
  const passphrase = await promptHidden("New vault passphrase (12+ characters): ");
  const confirm = await promptHidden("Repeat vault passphrase: ");
  if (passphrase !== confirm) throw Error("Passphrases do not match");
  saveVault(target, { username, password }, passphrase);
  console.log("Encrypted vault created at:", target);
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
