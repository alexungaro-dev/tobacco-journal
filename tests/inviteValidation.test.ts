import test from "node:test";
import assert from "node:assert/strict";
import { invitationHash, passwordError } from "../src/auth/inviteValidation";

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
