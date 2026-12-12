import "server-only";

/**
 * Tells someone a colleague has put them on their company's account. Sent
 * through Resend from the address log-in codes come from. With no Resend key
 * nothing is sent, and the invite still stands: the person can log in with
 * their address whenever they are told about it.
 */

const API_KEY = process.env.RESEND_API_KEY;
const FROM = process.env.EMAIL_FROM || "Butter <hello@updates.trybutter.ai>";
const REPLY_TO = process.env.EMAIL_REPLY_TO || undefined;
const SITE = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ?? "https://marketplace.trybutter.ai";

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Whether an email went out. */
export async function sendAdminInvite(to: string, inviter: string, company: string): Promise<boolean> {
  if (!API_KEY) return false;
  const line = `${inviter} added you to ${company}'s account on Butter Marketplace.`;
  const how = `Log in with this email address at ${SITE}/login`;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: FROM,
        to: [to],
        ...(REPLY_TO ? { reply_to: REPLY_TO } : {}),
        subject: `${company} on Butter Marketplace`,
        text: `${line}\n\n${how}`,
        html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#11110f">
  <p style="margin:0 0 12px;font-size:15px">${escape(line)}</p>
  <p style="margin:0;font-size:15px"><a href="${SITE}/login">Log in</a> with this email address.</p>
</div>`,
      }),
    });
    if (!res.ok) console.error(`[buyer invite] email not sent: ${res.status} ${(await res.text()).slice(0, 200)}`);
    return res.ok;
  } catch (err) {
    console.error("[buyer invite] email not sent", err);
    return false;
  }
}
