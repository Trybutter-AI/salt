/**
 * What each role on a buyer account may do. `lib/buyer-members.ts` asks these
 * before every change an account's own people make, and the People page asks
 * them to decide which controls to draw.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { canChangeRole, canManage, canRemove, isBuyerRole, rolesToGive, sameEmailDomain } from "../lib/buyer-roles.mjs";

const owner = { memberId: 1, role: "owner" };
const owner2 = { memberId: 2, role: "owner" };
const admin = { memberId: 3, role: "admin" };
const admin2 = { memberId: 4, role: "admin" };
const member = { memberId: 5, role: "member" };
const member2 = { memberId: 6, role: "member" };

test("owners and admins manage the account, members do not", () => {
  assert.equal(canManage("owner"), true);
  assert.equal(canManage("admin"), true);
  assert.equal(canManage("member"), false);
});

test("an owner gives any role, an admin only member, a member none", () => {
  assert.deepEqual(rolesToGive("owner"), ["member", "admin", "owner"]);
  assert.deepEqual(rolesToGive("admin"), ["member"]);
  assert.deepEqual(rolesToGive("member"), []);
});

test("an owner removes anyone else, an admin removes members, nobody removes themself", () => {
  assert.equal(canRemove(owner, owner2), true);
  assert.equal(canRemove(owner, admin), true);
  assert.equal(canRemove(owner, member), true);
  assert.equal(canRemove(owner, owner), false);

  assert.equal(canRemove(admin, member), true);
  assert.equal(canRemove(admin, admin2), false);
  assert.equal(canRemove(admin, owner), false);
  assert.equal(canRemove(admin, admin), false);

  assert.equal(canRemove(member, member2), false);
  assert.equal(canRemove(member, member), false);
});

test("only an owner changes a role, and never their own", () => {
  assert.equal(canChangeRole(owner, member), true);
  assert.equal(canChangeRole(owner, owner2), true);
  assert.equal(canChangeRole(owner, owner), false, "so an account always keeps the owner doing the changing");
  assert.equal(canChangeRole(admin, member), false);
  assert.equal(canChangeRole(member, member2), false);
});

test("knows a role from anything else", () => {
  assert.equal(isBuyerRole("admin"), true);
  assert.equal(isBuyerRole("Admin"), false);
  assert.equal(isBuyerRole(undefined), false);
});

test("compares the domain of two addresses without regard to case", () => {
  assert.equal(sameEmailDomain("ana@acme.com", "ben@ACME.com"), true);
  assert.equal(sameEmailDomain("ana@acme.com", "ben@acme.co"), false);
  assert.equal(sameEmailDomain("ana@acme.com", "ben@mail.acme.com"), false);
  assert.equal(sameEmailDomain("ana@acme.com", "acme.com"), false);
});
