import type { Metadata } from "next";
import Link from "next/link";
import { changeRoleAction, removePersonAction } from "../../actions/people";
import { listColleagues } from "../../../lib/buyer-members";
import { requireBuyer } from "../../../lib/buyer-portal";
import { BUYER_ROLES, ROLE_LABELS, canChangeRole, canRemove, rolesToGive } from "../../../lib/buyer-roles.mjs";
import { day } from "../../../lib/format";

export const metadata: Metadata = { title: "People", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * Everyone on the buyer's account and the role each has. Every member sees
 * the list; the controls drawn are the ones the viewer's role allows, and
 * `lib/buyer-members` checks the same rules again when one is used.
 */
export default async function PeoplePage() {
  const buyer = await requireBuyer("/people");
  const people = buyer.buyerId === null ? [] : await listColleagues(buyer.buyerId);

  return (
    <main className="wbSection">
      <div className="wbHeader">
        <h1 className="wbH1">People</h1>
        {buyer.buyerId !== null && rolesToGive(buyer.role).length > 0 && (
          <Link href="/people/add" className="wbBtn">
            Add
          </Link>
        )}
      </div>

      {people.length === 0 ? (
        <p className="wbEmpty">People opens with your first SOW or license.</p>
      ) : (
        <div className="wbPanel">
          <table className="wbTable">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Email</th>
                <th scope="col">Role</th>
                <th scope="col">Last login</th>
                <th scope="col" />
              </tr>
            </thead>
            <tbody>
              {people.map((person) => (
                <tr key={person.memberId}>
                  <td>{person.name}</td>
                  <td>{person.email}</td>
                  <td>
                    {canChangeRole(buyer, person) ? (
                      <form action={changeRoleAction} className="buyerRoleForm">
                        <input type="hidden" name="memberId" value={person.memberId} />
                        <select name="role" defaultValue={person.role} className="formInput formSelect" aria-label={`Role of ${person.email}`}>
                          {BUYER_ROLES.map((role) => (
                            <option key={role} value={role}>
                              {ROLE_LABELS[role]}
                            </option>
                          ))}
                        </select>
                        <button type="submit" className="formLinkBtn">
                          Save
                        </button>
                      </form>
                    ) : (
                      ROLE_LABELS[person.role]
                    )}
                  </td>
                  <td>{person.lastLoginAt ? day(person.lastLoginAt.toISOString()) : "Never"}</td>
                  <td className="buyerRowAction">
                    {canRemove(buyer, person) && (
                      <form action={removePersonAction}>
                        <input type="hidden" name="memberId" value={person.memberId} />
                        <button type="submit" className="formLinkBtn">
                          Remove
                        </button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
