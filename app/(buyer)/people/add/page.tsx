import type { Metadata } from "next";
import { redirect } from "next/navigation";
import AddPersonForm from "../../../components/buyer/AddPersonForm";
import { requireBuyer } from "../../../../lib/buyer-portal";
import { rolesToGive } from "../../../../lib/buyer-roles.mjs";

export const metadata: Metadata = { title: "Add a person", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** An owner or admin adds a colleague to the account. Anyone else is sent back to the list. */
export default async function AddPersonPage() {
  const buyer = await requireBuyer("/people/add");
  const roles = buyer.buyerId === null ? [] : rolesToGive(buyer.role);
  if (roles.length === 0) redirect("/people");

  return (
    <main className="wbSection">
      <div className="wbHeader">
        <h1 className="wbH1">Add a person</h1>
      </div>
      <AddPersonForm roles={roles} domain={buyer.email.slice(buyer.email.lastIndexOf("@") + 1)} />
    </main>
  );
}
