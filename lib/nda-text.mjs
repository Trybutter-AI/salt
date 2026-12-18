/**
 * The mutual NDA a buyer signs before the sample room opens.
 *
 * The wording is Butter's mutual NDA as last marked up with NimbleMind (v3,
 * 14 December 2026), every tracked change accepted, with the other party's
 * name left to fill in. It is a contract: do not reword it here. New wording
 * takes a new NDA_VERSION, which asks everyone to sign again; what people
 * signed before is kept whole in `buyer_nda_signatures.agreement`.
 */
export const NDA_VERSION = "2026-12-14";

const BLANK = "____________________";

/** @type {string[]} */
const PARAGRAPHS = [
  "BUTTER SERVICES, INC.",
  "MUTUAL NONDISCLOSURE AGREEMENT",
  "This Mutual Nondisclosure Agreement (this “Agreement”) is made as of {date}, by and between Butter Services, Inc., a Delaware corporation (the “Company”), and {company} (“Counterparty”). Each party has disclosed and/or may further disclose its Confidential Information (as defined below) to the other in connection with the Relationship (as defined below) pursuant to the terms and conditions of this Agreement. As used herein, the term “Discloser” shall refer to the Company whenever the context refers to the Company’s Confidential Information being disclosed to Counterparty, which is referred to as “Recipient” in that context. Conversely, the term “Discloser” shall refer to Counterparty whenever the context refers to Counterparty’s Confidential Information being disclosed to the Company, which is referred to as “Recipient” in that context.",
  "RECITALS",
  "The parties wish to explore a possible business opportunity of mutual interest regarding the potential licensing and supply of data (the “Relationship”) in connection with which Discloser has disclosed and/or may further disclose its Confidential Information (as defined below) to Recipient. This Agreement is intended to allow the parties to continue to discuss and evaluate the Relationship while protecting Discloser’s Confidential Information (including Confidential Information previously disclosed to Recipient) against unauthorized use or disclosure.",
  "AGREEMENT",
  "In consideration of the premises and mutual covenants herein, the parties hereby agree as follows:",
  "1. Definition of Confidential Information. “Confidential Information” means information and physical material not generally known or available outside Discloser and information and physical material entrusted to Discloser in confidence by third parties. Confidential Information includes, without limitation: technical data, trade secrets, know-how, research, product or service ideas or plans, software codes and designs, algorithms, developments, inventions, patent applications, laboratory notebooks, processes, formulas, techniques, mask works, engineering designs and drawings, hardware configuration information, agreements with third parties, lists of, or information relating to, employees and consultants of the Discloser (including, but not limited to, the names, contact information, jobs, compensation, and expertise of such employees and consultants), lists of, or information relating to, suppliers and customers, price lists, pricing methodologies, cost data, market share data, marketing plans, licenses, contract information, business plans, financial forecasts, historical financial data, budgets or other business information disclosed by Discloser (whether by oral, written, graphic or machine-readable format), which Confidential Information is designated in writing to be confidential or proprietary, or if given orally, is confirmed in writing as having been disclosed as confidential or proprietary within a reasonable time (not to exceed thirty (30) days) after the oral disclosure, or which information would, under the circumstances, appear to a reasonable person to be confidential or proprietary.",
  "2. Nondisclosure of Confidential Information. Recipient shall not use any Confidential Information disclosed to it by Discloser for its own use or for any purpose other than to carry out discussions concerning, and the undertaking of, the Relationship. Recipient shall not disclose or permit disclosure of any Confidential Information of Discloser to third parties or to employees of Recipient, other than directors, officers, employees, consultants and agents of Recipient who are required to have the information in order to carry out the discussions regarding the Relationship. Recipient shall take reasonable measures to protect the secrecy of and avoid disclosure or use of Confidential Information of Discloser in order to prevent it from falling into the public domain or the possession of persons other than those persons authorized under this Agreement to have any such information. Such measures shall include the degree of care that Recipient utilizes to protect its own Confidential Information of a similar nature. Recipient shall notify Discloser of any misuse, misappropriation or unauthorized disclosure of Confidential Information of Discloser which may come to Recipient’s attention. Without limiting the foregoing, Recipient shall not, without Discloser's prior written consent, (i) license, sublicense, sell, distribute, or otherwise make available to any third party any Confidential Information, including any data, footage, recordings, or samples, or any portion or derivative thereof, whether as a sample, demonstration, or deliverable; (ii) include any Confidential Information in any dataset, catalogue, or product offered to third parties; (iii) use any Confidential Information to train, fine-tune, evaluate, or benchmark any machine learning or artificial intelligence model; or (iv) otherwise derive any revenue or other financial benefit from any Confidential Information. Any such use shall be permitted only under a definitive written agreement between the parties. Notwithstanding the foregoing and Section 5, Recipient may, with Discloser’s prior written approval (including by email), share approved samples and dataset descriptions with prospective customers solely to evaluate a potential commercial relationship, without a separate definitive agreement. Each such customer must be bound by confidentiality obligations at least as protective as those in this Agreement. Despite Section 3(f), the materials remain Confidential Information. This approval does not authorize commercialization or any use described in clause (iii) above.",
  "3. Exceptions. Notwithstanding the above, information disclosed hereunder shall not be considered “Confidential Information” as defined herein where Recipient can prove that such information:",
  "(a) was in the public domain at the time it was disclosed or has entered the public domain through no fault of Recipient;",
  "(b) was known to Recipient, without restriction, at the time of disclosure, as demonstrated by files in existence at the time of disclosure;",
  "(c) was independently developed by Recipient without any use of the Confidential Information, as demonstrated by files created at the time of such independent development;",
  "(d) is disclosed generally to third parties by Discloser without restrictions similar to those contained in this Agreement;",
  "(e) becomes known to Recipient, without restriction, from a source other than Discloser without breach of this Agreement by Recipient and otherwise not in violation of Discloser’s rights;",
  "(f) is disclosed with the prior written approval of Discloser; or",
  "(g) is required to be disclosed pursuant to an order or requirement of a court, administrative agency, or other governmental body, provided Recipient complies with Section 8.",
  "4. Return of Materials. Recipient may make copies of Confidential Information as reasonably necessary to carry out the Relationship, and any such copies shall remain Confidential Information. Upon Discloser’s written request or within ten (10) days after the Relationship has been rejected or concluded, Recipient shall, at Discloser’s election, promptly return or destroy all materials and copies containing Discloser’s Confidential Information. Recipient may retain (i) if the parties enter into a definitive written agreement regarding the Relationship, or if retention is required by applicable law, regulation or court order, one archival copy solely for legal or compliance purposes and (ii) copies maintained in routine backups that are not reasonably accessible in the ordinary course until overwritten or deleted, provided all retained copies remain subject to this Agreement, including Section 2, for as long as they are retained, notwithstanding Section 10, and are not used for any other purpose. Upon request, Recipient shall certify destruction in writing.",
  "5. No Rights Granted. Nothing in this Agreement shall be construed as granting any rights under any patent, copyright or other intellectual property right of Discloser, nor shall this Agreement grant Recipient any rights in or to Discloser’s Confidential Information other than the limited right to review such Confidential Information solely for the purpose of determining whether to enter into the Relationship. Nothing in this Agreement requires the disclosure of any Confidential Information, which shall be disclosed, if at all, solely at Discloser’s option. Nothing in this Agreement requires the Discloser to proceed with the Relationship or any transaction in connection with which the Confidential Information may be disclosed.",
  "6. No Representations Made. Recipient acknowledges that neither Discloser, nor any of its representatives, in the course of providing the Confidential Information as contemplated hereunder, is making any representation or warranty (express or implied) as to the accuracy or completeness of any such information, and Recipient assumes full responsibility for all conclusions derived from such information. Recipient shall be entitled to, and shall, rely solely on representations and warranties made in a definitive agreement, if any, relating to the Relationship.",
  "7. No Reverse Engineering. Recipient shall not modify, reverse engineer, decompile, create other works from or disassemble any software programs contained in the Confidential Information of Discloser unless permitted in writing by Discloser.",
  "8. Notice of Compelled Disclosure. If Recipient or any person to whom Recipient has disclosed Confidential Information becomes legally compelled to disclose any Confidential Information, Recipient shall, to the extent legally permitted, provide Discloser with prompt written notice so Discloser may seek a protective order or other appropriate remedy, or waive compliance with this Agreement. If no protective order or other remedy is obtained, or Discloser directs Recipient to disclose, Recipient may disclose only the portion legally required and shall use reasonable efforts to obtain confidential treatment.",
  "9. Common Interest Agreement. Intentionally omitted.",
  "10. Term. The foregoing commitments of each party shall survive any termination of the Relationship between the parties, and shall continue for a period terminating two (2) years from the date on which Confidential Information is last disclosed under this Agreement.",
  "11. Independent Contractors. The parties are independent contractors, and nothing contained in this Agreement shall be construed to constitute the parties as partners, joint venturers, co-owners or otherwise as participants in a joint or common undertaking.",
  "12. Remedies. Each party’s obligations set forth in this Agreement are necessary and reasonable in order to protect Discloser and its business. Due to the unique nature of Discloser’s Confidential Information, monetary damages may be inadequate to compensate Discloser for any breach by Recipient of its covenants and agreements set forth in this Agreement. Accordingly, the parties each agree and acknowledge that any such violation or threatened violation may cause irreparable injury to Discloser and, in addition to any other remedies that may be available, in law, in equity or otherwise, Discloser shall be entitled to obtain injunctive relief against the threatened breach of this Agreement or the continuation of any such breach by Recipient.",
  "13. Miscellaneous.",
  "(a) Governing Law. The validity, interpretation, construction and performance of this Agreement, and all acts and transactions pursuant hereto and the rights and obligations of the parties hereto shall be governed, construed and interpreted in accordance with the laws of the state of California, without giving effect to principles of conflicts of law.",
  "(b) Entire Agreement. This Agreement sets forth the entire agreement and understanding of the parties relating to the subject matter herein and supersedes all prior or contemporaneous discussions, understandings and agreements, whether oral or written, between them relating to the subject matter hereof.",
  "(c) Amendments and Waivers. No modification of or amendment to this Agreement, nor any waiver of any rights under this Agreement, shall be effective unless in writing signed by the parties to this Agreement. No delay or failure to require performance of any provision of this Agreement shall constitute a waiver of that provision as to that or any other instance.",
  "(d) Successors and Assigns. This Agreement shall bind and benefit each party and its respective successors and permitted assigns. Neither party may assign or transfer this Agreement, or any rights or obligations under it, without the other party’s prior written consent, except that either party may assign this Agreement without consent to an affiliate or to a successor in connection with a merger, reorganization, or sale of all or substantially all of the assets to which this Agreement relates, provided that the assignee agrees in writing to be bound by this Agreement. No assignment shall relieve the assigning party of its obligations. Any attempted assignment in violation of this Section is void. Neither party may transfer the other party’s Confidential Information except in accordance with this Section and subject to this Agreement.",
  "(e) Notices. Any notice, demand, or request required or permitted under this Agreement shall be in writing and shall be deemed given when delivered personally, upon delivery by overnight courier, or when sent by email if the sender does not receive an automated failure or bounce notice. Notices shall be sent to the applicable party at the address or email address set forth on the signature page, as updated by written notice. Notices sent by U.S. mail shall be deemed given 48 hours after deposit by certified or registered mail, postage prepaid.",
  "(f) Severability. If one or more provisions of this Agreement are held to be unenforceable under applicable law, the parties agree to renegotiate such provision in good faith. In the event that the parties cannot reach a mutually agreeable and enforceable replacement for such provision, then (i) such provision shall be excluded from this Agreement, (ii) the balance of the Agreement shall be interpreted as if such provision were so excluded and (iii) the balance of the Agreement shall be enforceable in accordance with its terms.",
  "(g) Construction. This Agreement is the result of negotiations between and has been reviewed by each of the parties hereto and their respective counsel, if any; accordingly, this Agreement shall be deemed to be the product of all of the parties hereto, and no ambiguity shall be construed in favor of or against any one of the parties hereto.",
  "(h) Counterparts. This Agreement may be executed in any number of counterparts, each of which when so executed and delivered shall be deemed an original, and all of which together shall constitute one and the same agreement. Execution of a facsimile or scanned copy will have the same force and effect as execution of an original, and a facsimile or scanned signature will be deemed an original and valid signature.",
  "The parties have executed this Mutual Nondisclosure Agreement as of the date first above written.",
];

/* Butter signs every copy in advance, so the agreement is complete once the other party signs. */
const BUTTER = [
  "THE COMPANY: BUTTER SERVICES, INC.",
  "Signed electronically by: Jianing Tu",
  "Title: COO",
  "Address: 612 Fell Street, San Francisco, CA, United States 94012",
  "Email: jia@trybutter.ai",
];

/**
 * The agreement in full, a blank line between paragraphs. With no signer it
 * is the form to read; with one it is what they signed.
 *
 * @param {{ company: string, name: string, title: string, address: string, email: string, date: string } | null} [signer]
 */
export function ndaText(signer = null) {
  /* Filled through a function: a "$&" in a company's name is text, not a pattern. */
  const body = PARAGRAPHS.map((p) =>
    p.replace("{company}", () => signer?.company ?? BLANK).replace("{date}", () => signer?.date ?? BLANK)
  );
  const counterparty = signer
    ? [
        `COUNTERPARTY: ${signer.company}`,
        `Signed electronically by: ${signer.name}`,
        `Title: ${signer.title}`,
        `Address: ${signer.address}`,
        `Email: ${signer.email}`,
        `Date: ${signer.date}`,
      ]
    : [];
  return [...body, BUTTER.join("\n"), ...(signer ? [counterparty.join("\n")] : [])].join("\n\n");
}

const FIELDS = /** @type {const} */ ({ company: 200, name: 200, title: 200, address: 500 });

/**
 * What the form sent, each on one line and cut to length, or null if
 * anything is missing.
 *
 * @param {FormData} form
 */
export function readSigner(form) {
  const read = (/** @type {keyof typeof FIELDS} */ key) =>
    String(form.get(key) ?? "").replace(/\s+/g, " ").trim().slice(0, FIELDS[key]);
  const typed = { company: read("company"), name: read("name"), title: read("title"), address: read("address") };
  return { typed, complete: Object.values(typed).every(Boolean) && form.get("agree") === "on" };
}
