import type { Mail } from "./mail";

/** How long a link to reset a password works. */
export const RESET_LINK_MINUTES = 60;

/** Who an account email goes to. */
export interface Recipient {
  readonly name: string;
  readonly email: string;
}

/**
 * The email with the link that lets `user` choose a new password on the server at `publicUrl`,
 * which says which server it is when people use several.
 */
export function passwordResetMail(user: Recipient, link: string, publicUrl: string): Mail {
  return {
    to: user.email,
    subject: "Reset your KanBranch password",
    text: [
      `Hello ${user.name},`,
      `Someone asked to reset the password of your KanBranch account at ${publicUrl}. To choose a new one, open this link within ${RESET_LINK_MINUTES} minutes:`,
      link,
      "If it wasn't you, ignore this email: your password stays as it is.",
    ].join("\n\n"),
  };
}
