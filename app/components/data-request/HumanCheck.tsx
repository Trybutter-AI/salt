"use client";

import Script from "next/script";
import { useTransition, type FormEvent } from "react";
import { requestFormReset } from "react-dom";
import {
  CAPTCHA_ACTION,
  HONEYPOT_FIELD,
  RECAPTCHA_FIELD,
  RECAPTCHA_SITE_KEY,
} from "../../../lib/human-fields";
import styles from "./data-request.module.css";

/**
 * reCAPTCHA Enterprise, score based: on submit the page asks Google for a
 * token and posts it with the fields, and the seller app decides. A token
 * lasts two minutes and is spent on use, so one is fetched on each submit.
 *
 * With no site key set the form posts without one.
 */

type Grecaptcha = {
  enterprise: {
    ready(cb: () => void): void;
    execute(siteKey: string, options: { action: string }): Promise<string>;
  };
};

declare global {
  interface Window {
    grecaptcha?: Grecaptcha;
  }
}

const SCRIPT_WAIT_MS = 5000;

async function recaptchaToken(): Promise<string> {
  const deadline = Date.now() + SCRIPT_WAIT_MS;
  while (!window.grecaptcha?.enterprise && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const enterprise = window.grecaptcha?.enterprise;
  /* Blocked by an extension or a network that cannot reach Google. The form
     posts with no token and the server answers with what to do. */
  if (!enterprise) return "";
  await new Promise<void>((resolve) => enterprise.ready(resolve));
  try {
    return await enterprise.execute(RECAPTCHA_SITE_KEY, { action: CAPTCHA_ACTION });
  } catch {
    return "";
  }
}

/**
 * Wraps a useActionState dispatch so each submit carries a fresh token.
 * Pass `onSubmit` to the form beside its `action`, and fold `preparing` into
 * the pending state the button already shows.
 */
export function useHumanSubmit(dispatch: (formData: FormData) => void) {
  const [preparing, startTransition] = useTransition();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    if (!RECAPTCHA_SITE_KEY) return;
    event.preventDefault();
    const form = event.currentTarget;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const formData = new FormData(form, submitter);

    startTransition(async () => {
      formData.set(RECAPTCHA_FIELD, await recaptchaToken());
      startTransition(() => {
        /* The reset a form action gets for free. */
        requestFormReset(form);
        dispatch(formData);
      });
    });
  }

  return { onSubmit, preparing };
}

/** Goes inside the form: the honeypot, and the reCAPTCHA script. */
export function HumanFields() {
  return (
    <>
      <label className={styles.trap} aria-hidden="true">
        Website
        <input type="text" name={HONEYPOT_FIELD} tabIndex={-1} autoComplete="off" defaultValue="" />
      </label>
      {RECAPTCHA_SITE_KEY && (
        <Script
          id="recaptcha-enterprise"
          src={`https://www.google.com/recaptcha/enterprise.js?render=${RECAPTCHA_SITE_KEY}`}
          strategy="afterInteractive"
        />
      )}
    </>
  );
}
