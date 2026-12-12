import "server-only";
import Stripe from "stripe";

/** Stripe, or null when `STRIPE_SECRET_KEY` is not set and nothing can be charged. */
const secretKey = process.env.STRIPE_SECRET_KEY;

export const stripe: Stripe | null = secretKey ? new Stripe(secretKey) : null;
