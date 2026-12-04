/**
 * What the request form sends along with its fields to show a person filled it
 * in. The names and the action are the seller app's (its lib/auth/human-fields.ts),
 * which is where the form is checked.
 */

/** The reCAPTCHA token, under the name Google's own widget uses. */
export const RECAPTCHA_FIELD = "g-recaptcha-response";

/**
 * A field no person sees or fills. It is off screen, skipped by the tab
 * order and hidden from assistive technology; a value in it means a script
 * filled every input it found.
 */
export const HONEYPOT_FIELD = "company_website";

/** reCAPTCHA scores a token for an action name, and the server checks it. */
export const CAPTCHA_ACTION = "DATA_REQUEST";

/** The seller app's public site key, inlined at build time. Empty means no token is sent. */
export const RECAPTCHA_SITE_KEY = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY?.trim() ?? "";
