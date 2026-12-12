/**
 * What each role on a buyer account may do.
 *
 * An account's people are its members, and each is an owner, an admin or a
 * member, the same three the seller app's workspaces have. Kept apart from
 * the queries so the rules can be read, and tested, in one place.
 *
 * Nobody acts on themself here. That is what keeps an account from losing
 * its last owner: an owner cannot step down or leave, only be changed by
 * another owner, and there is always the one doing the changing.
 */

/** @typedef {"owner" | "admin" | "member"} BuyerRole */

/** @type {BuyerRole[]} */
export const BUYER_ROLES = ["owner", "admin", "member"];

/** @type {Record<BuyerRole, string>} */
export const ROLE_LABELS = { owner: "Owner", admin: "Admin", member: "Member" };

/** @param {unknown} value @returns {value is BuyerRole} */
export function isBuyerRole(value) {
  return typeof value === "string" && BUYER_ROLES.includes(/** @type {BuyerRole} */ (value));
}

/** Owners and admins change the delivery details and the people. @param {BuyerRole} role */
export function canManage(role) {
  return role === "owner" || role === "admin";
}

/** The roles this role may add someone as. @param {BuyerRole} role @returns {BuyerRole[]} */
export function rolesToGive(role) {
  if (role === "owner") return ["member", "admin", "owner"];
  if (role === "admin") return ["member"];
  return [];
}

/**
 * @param {{ memberId: number, role: BuyerRole }} actor
 * @param {{ memberId: number, role: BuyerRole }} target
 */
export function canRemove(actor, target) {
  if (actor.memberId === target.memberId) return false;
  if (actor.role === "owner") return true;
  return actor.role === "admin" && target.role === "member";
}

/**
 * @param {{ memberId: number, role: BuyerRole }} actor
 * @param {{ memberId: number }} target
 */
export function canChangeRole(actor, target) {
  return actor.role === "owner" && actor.memberId !== target.memberId;
}

/** Whether two addresses are at the same domain. @param {string} a @param {string} b */
export function sameEmailDomain(a, b) {
  const domain = (/** @type {string} */ email) => email.slice(email.lastIndexOf("@") + 1).trim().toLowerCase();
  return a.includes("@") && b.includes("@") && domain(a) !== "" && domain(a) === domain(b);
}
