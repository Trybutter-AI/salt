import { appUrl } from "./urls";

export type DataRequestState = { status: "idle" | "error" | "sent"; message?: string };

const FAILED = "We couldn't send that. Try again.";

/**
 * Posts the form from the visitor's browser to the seller app, which checks,
 * stores and announces it the same way as a request made on trybutter.ai. No
 * cookies go with it.
 */
export async function sendDataRequest(
  _prev: DataRequestState,
  formData: FormData
): Promise<DataRequestState> {
  try {
    const res = await fetch(appUrl("/api/data-requests"), {
      method: "POST",
      body: formData,
      credentials: "omit",
      signal: AbortSignal.timeout(20_000),
    });
    const state = (await res.json()) as DataRequestState;
    if (state.status === "sent" || (state.status === "error" && state.message)) return state;
  } catch {
    /* Offline, blocked, or an answer that isn't ours. */
  }
  return { status: "error", message: FAILED };
}
