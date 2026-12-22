import type { Metadata } from "next";
import { redirect } from "next/navigation";
import NdaForm from "../../../components/buyer/NdaForm";
import { storedName } from "../../../../lib/account";
import { requireBuyer } from "../../../../lib/buyer-portal";
import { day } from "../../../../lib/format";
import { roomOpen, signedNda } from "../../../../lib/nda";
import { NDA_VERSION, ndaText } from "../../../../lib/nda-text.mjs";
import { localPath } from "../../../../lib/urls";

export const metadata: Metadata = { title: "Mutual NDA", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * The mutual NDA: the agreement and the form that signs it, which the sample
 * room sends everyone to first. Once signed, the copy they signed.
 */
export default async function NdaPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const buyer = await requireBuyer("/samples/nda");
  const [signed, name] = await Promise.all([signedNda(buyer.memberId), storedName(buyer.memberId)]);
  /* Nothing to sign when Butter already holds the company's NDA. */
  if (!signed && (await roomOpen(buyer.memberId, buyer.buyerId))) redirect(localPath(next, "/samples"));
  const [, , ...paragraphs] = (signed?.agreement ?? ndaText()).split("\n\n");

  return (
    <main className="buyerPage">
      <h1 className="buyerH2 buyerH2First">Mutual Nondisclosure Agreement</h1>
      {signed ? (
        <p className="formMsg-success">Signed {day(signed.signedAt.toISOString())}</p>
      ) : (
        <p>Sign to open the sample room.</p>
      )}
      <div className="buyerAgreement">
        {paragraphs.map((text, n) => (
          <p key={n}>{text}</p>
        ))}
      </div>
      {!signed && <NdaForm version={NDA_VERSION} next={localPath(next, "/samples")} company={buyer.company ?? ""} name={name} />}
    </main>
  );
}
