import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { invitationHash, missingNames, passwordError } from "../src/auth/inviteValidation";

const base = "https://example.test/auth/invite";
const token = "a".repeat(56);
const fragment = "#token_hash=" + token + "&type=invite";

test("only the dedicated invitation fragment is accepted", () => {
  assert.equal(invitationHash(new URL(base + fragment)), token);
  for (const suffix of [
    "", "?code=x" + fragment, "?token_hash=" + token + "&type=invite",
    fragment + "&token_hash=" + token, fragment + "&access_token=x",
    fragment.replace("type=invite", "type=recovery"),
    fragment.replace(token, "bad"), fragment.replace(token, "x".repeat(257)),
  ]) assert.equal(invitationHash(new URL(base + suffix)), null);
  assert.equal(invitationHash(new URL("https://example.test/auth/recovery" + fragment)), null);
});

test("invitation password requires twelve characters and exact confirmation", () => {
  for (const value of ["", "a".repeat(11), "😀".repeat(6)]) {
    assert.equal(passwordError(value, value), "auth.errors.password");
  }
  assert.equal(passwordError("a".repeat(12), "a".repeat(13)), "auth.errors.mismatch");
  assert.equal(passwordError("a".repeat(12), "a".repeat(12)), null);
});

test("name patch preserves existing fields and omits unrelated metadata", () => {
  const input = { given_name: "New", family_name: "李" };
  assert.deepEqual(missingNames(input, { given_name: "Old", age_declaration: {} }), { family_name: "李" });
  assert.deepEqual(missingNames(input, { family_name: "Old" }), { given_name: "New" });
  assert.deepEqual(missingNames({ given_name: null, family_name: null }, {}), {});
});

test("email has one fragment invitation and a separate permanent sign-in link", () => {
  const html = readFileSync(new URL("../supabase/templates/invite.html", import.meta.url), "utf8");
  assert.equal(html.match(/\.TokenHash/g)?.length, 1);
  assert.doesNotMatch(html, /ConfirmationURL|<script|<img|https?:\/\//i);
  const links = [...html.matchAll(/href="([^"]+)"/g)].map(match => match[1]
    .replace("{{ .SiteURL }}", "https://example.test")
    .replace("{{ .TokenHash }}", token).replace("&amp;", "&"));
  assert.equal(links.length, 2);
  assert.equal(invitationHash(new URL(links[0])), token);
  assert.equal(links[1], "https://example.test");
});
