import type { Metadata } from "next";
import { InviteAdminForm, NameForm } from "../../components/buyer/AccountForms";
import { requireBuyer } from "../../../lib/buyer-portal";
import { listAdmins, storedName } from "../../../lib/account";
import { day } from "../../../lib/format";

export const metadata: Metadata = { title: "Settings", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** The buyer's own name, and who else is an admin of their company's account. */
export default async function SettingsPage() {
  const buyer = await requireBuyer("/settings");
  const [name, admins] = await Promise.all([
    storedName(buyer.inviteId),
    buyer.buyerId === null ? [] : listAdmins(buyer.buyerId, buyer.inviteId),
  ]);

  return (
    <main className="buyerPage">
      {/* The sidebar names the page; this is for screen readers. */}
      <h1 className="wbSrOnly">Settings</h1>

      <h2 className="buyerH2 buyerH2First">Account</h2>
      <NameForm name={name} />

      <h2 className="buyerH2">Admins</h2>
      {buyer.buyerId === null ? (
        <p className="wbEmpty">Inviting opens with your first SOW or license.</p>
      ) : (
        <>
          <table className="wbTable buyerList">
            <thead>
              <tr>
                <th scope="col">Email</th>
                <th scope="col">Name</th>
                <th scope="col">Last log-in</th>
              </tr>
            </thead>
            <tbody>
              {admins.map((admin) => (
                <tr key={admin.email}>
                  <td className="wbMono">
                    {admin.email}
                    {admin.you && " (you)"}
                  </td>
                  <td>{admin.name}</td>
                  <td>{day(admin.lastLoginAt?.toISOString() ?? null) ?? "Not yet"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3 className="buyerH3">Invite</h3>
          <InviteAdminForm />
        </>
      )}
    </main>
  );
}
