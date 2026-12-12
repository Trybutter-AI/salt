import type { Metadata } from "next";
import Link from "next/link";
import { NameForm } from "../../components/buyer/AccountForms";
import { changeRoleAction, removePersonAction } from "../../actions/people";
import { storedName } from "../../../lib/account";
import { listColleagues } from "../../../lib/buyer-members";
import { requireBuyer } from "../../../lib/buyer-portal";
import { BUYER_ROLES, ROLE_LABELS, canChangeRole, canRemove, rolesToGive } from "../../../lib/buyer-roles.mjs";
import { day } from "../../../lib/format";

export const metadata: Metadata = { title: "Settings", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * The member's own name, then everyone on the account and the role each
 * has. Every member sees the list; the controls drawn are the ones the
 * viewer's role allows, and `lib/buyer-members` checks the same rules again
 * when one is used.
 */
export default async function SettingsPage() {
  const buyer = await requireBuyer("/settings");
  const [name, people] = await Promise.all([
    storedName(buyer.memberId),
    buyer.buyerId === null ? [] : listColleagues(buyer.buyerId),
  ]);
  const adds = buyer.buyerId !== null && rolesToGive(buyer.role).length > 0;

  return (
    <main className="buyerPage">
      {/* The sidebar names the page; this is for screen readers. */}
      <h1 className="wbSrOnly">Settings</h1>

      <h2 className="buyerH2 buyerH2First">Account</h2>
      <NameForm name={name} />

      <h2 className="buyerH2">People</h2>
      {people.length === 0 ? (
        <p className="wbEmpty">People opens with your first SOW or license.</p>
      ) : (
        <table className="wbTable buyerList">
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
                <td className="wbMono">{person.email}</td>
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
      )}
      {adds && (
        <Link href="/people/add" className="buyerBtn">
          Add
        </Link>
      )}
    </main>
  );
}
