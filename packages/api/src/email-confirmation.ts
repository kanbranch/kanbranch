/**
 * Whether people need a confirmed email to use an account with a password: `optional` signs them
 * in as soon as they sign up, `required` only once they confirmed it, which keeps the server from
 * telling which addresses have an account.
 */
export const EMAIL_CONFIRMATIONS = ["optional", "required"] as const;
export type EmailConfirmation = (typeof EMAIL_CONFIRMATIONS)[number];

/**
 * The header a sign-in carries the token of a confirmation link in, which the web app takes from
 * the page the link leads to. The right password with it confirms the address.
 */
export const EMAIL_TOKEN_HEADER = "X-Email-Token";
