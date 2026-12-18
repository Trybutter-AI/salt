import type { Metadata } from "next";
import DataRequestForm from "../../components/data-request/DataRequestForm";
import { startFrom } from "../../../lib/data-request-fields";

export const metadata: Metadata = {
  title: "Request data",
  description:
    "Tell Butter what demonstration data you need: data type, hardware rig, sensor data, site type and volume.",
  alternates: { canonical: "/data-request" },
};

export default async function DataRequestPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  /* "Ask about this" on a card arrives with the card filled in. */
  const start = startFrom(await searchParams);

  return (
    <main className="formSection formSectionWide">
      <h1 className="formH1">Request data</h1>
      <DataRequestForm key={start?.brief ?? "any"} start={start} />
    </main>
  );
}
