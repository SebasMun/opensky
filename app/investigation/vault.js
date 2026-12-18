"use strict";

// AES-256-GCM encrypted DEMO credential vault. Never commit the vault file.
// The passphrase is supplied interactively at startup, not persisted.
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const readline = require("node:readline");
const { stdin, stdout } = require("node:process");
const SCRYPT = { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
function derive(passphrase, salt) {
  if (typeof passphrase !== "string" || passphrase.length < 12)
    throw Error("Vault passphrase must contain at least 12 characters");
  return crypto.scryptSync(passphrase, salt, 32, SCRYPT);
}
function encryptCredentials(credentials, passphrase) {
  if (!credentials || typeof credentials.username !== "string" ||
      typeof credentials.password !== "string" ||
      !credentials.username || !credentials.password)
    throw Error("Username and password required");
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", derive(passphrase, salt), iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify({ username: credentials.username, password: credentials.password }), "utf8"),
    cipher.final(),
  ]);
  return JSON.stringify({
    version: 1, algorithm: "aes-256-gcm", kdf: "scrypt",
    salt: salt.toString("base64"), iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    ciphertext: ciphertext.toString("base64"),
  });
}
function decryptCredentials(payload, passphrase) {
  const envelope = JSON.parse(payload);
  if (envelope.version !== 1 || envelope.algorithm !== "aes-256-gcm" || envelope.kdf !== "scrypt")
    throw Error("Unsupported vault format");
  const salt = Buffer.from(envelope.salt, "base64");
  const iv = Buffer.from(envelope.iv, "base64");
  const tag = Buffer.from(envelope.tag, "base64");
  if (salt.length !== 16 || iv.length !== 12 || tag.length !== 16)
    throw Error("Invalid vault parameters");
  const decipher = crypto.createDecipheriv("aes-256-gcm", derive(passphrase, salt), iv);
  decipher.setAuthTag(tag);
  return JSON.parse(Buffer.concat([
    decipher.update(Buffer.from(envelope.ciphertext, "base64")),
    decipher.final(),
  ]).toString("utf8"));
}
function saveVault(filename, credentials, passphrase) {
  const target = path.resolve(filename);
  fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
  fs.writeFileSync(target, encryptCredentials(credentials, passphrase), { flag: "wx", mode: 0o600 });
  return target;
}
function loadVault(filename, passphrase) {
  return decryptCredentials(fs.readFileSync(filename, "utf8"), passphrase);
}
function promptHidden(prompt) {
  if (!stdin.isTTY) throw Error("Interactive terminal required for secret input");
  return new Promise((resolve, reject) => {
    const rl = readline.createInterface({ input: stdin, output: stdout, terminal: true });
    const original = rl._writeToOutput;
    rl._writeToOutput = function (value) {
      if (value.includes("\n") || value.includes("\r")) original.call(rl, value);
      else if (!this._hideInput) original.call(rl, value);
    };
    rl._hideInput = false;
    rl.question(prompt, (answer) => {
      rl.close();
      resolve(answer);
    });
    rl._hideInput = true;
    rl.once("SIGINT", () => { rl.close(); reject(Error("Cancelled")); });
  });
}
module.exports = { encryptCredentials, decryptCredentials, saveVault, loadVault, promptHidden };
