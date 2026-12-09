import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyNames, normalizeName, profileInitials, signupNames } from "../src/auth/profile";

test("profile names normalize optional values and count Unicode code points", () => {
  assert.equal(normalizeName("  "), null);
  assert.equal(normalizeName("  D’Ávila 李  "), "D’Ávila 李");
  assert.equal(normalizeName("𠮷".repeat(80)).length, 160);
  assert.throws(() => normalizeName("𠮷".repeat(81)));
  assert.throws(() => normalizeName("A\nB"));
});

test("initials use grapheme clusters and either optional name independently", () => {
  assert.equal(profileInitials(emptyNames, "it"), "");
  assert.equal(profileInitials({ ...emptyNames, family_name: "李" }, "it"), "李");
  assert.equal(profileInitials({ ...emptyNames, given_name: "élise" }, "en"), "É");
  assert.equal(profileInitials({ given_name: "élise", family_name: "D’Ávila" }, "it"), "ÉD");
});

test("signup metadata is optional and cannot supply other profile fields", () => {
  assert.deepEqual(signupNames(undefined), {});
  assert.deepEqual(signupNames({ id: "another-user", given_name: 17, family_name: " 李 " }), { family_name: "李" });
  assert.deepEqual(signupNames({ given_name: "A\nB", family_name: " ".repeat(100) }), {});
});
