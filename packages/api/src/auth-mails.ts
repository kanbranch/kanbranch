import type { Mail } from "./mail";

/** How long a link to reset a password works. */
export const RESET_LINK_MINUTES = 60;

/** How long a link to confirm an email works. */
export const CONFIRM_LINK_HOURS = 24;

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

/**
 * The email with the link that confirms `user`'s address, which workspace owners need before
 * they can add them.
 */
export function confirmEmailMail(user: Recipient, link: string, publicUrl: string): Mail {
  return {
    to: user.email,
    subject: "Confirm your email for KanBranch",
    text: [
      `Hello ${user.name},`,
      `Confirm that ${user.email} is yours, so that people can add you to their workspaces on KanBranch at ${publicUrl}. Open this link within ${CONFIRM_LINK_HOURS} hours:`,
      link,
      "If you didn't create this account, ignore this email.",
    ].join("\n\n"),
  };
}

/**
 * The email asking `user`, at the address their account has, to approve changing it to
 * `newEmail`, so a stolen session alone can't move the account to another address.
 */
export function approveEmailChangeMail(
  user: Recipient,
  newEmail: string,
  link: string,
  publicUrl: string,
): Mail {
  return {
    to: user.email,
    subject: "Approve your new email for KanBranch",
    text: [
      `Hello ${user.name},`,
      `Someone asked to change the email of your KanBranch account at ${publicUrl} from ${user.email} to ${newEmail}. To approve it, open this link within ${CONFIRM_LINK_HOURS} hours:`,
      link,
      `We'll then email ${newEmail} a link to confirm it, and your email changes once it is opened.`,
      "If it wasn't you, ignore this email, and change your password: your email stays as it is.",
    ].join("\n\n"),
  };
}

/** The email with the link that makes `user.email`, a new address, their account's email. */
export function confirmNewEmailMail(user: Recipient, link: string, publicUrl: string): Mail {
  return {
    to: user.email,
    subject: "Confirm your new email for KanBranch",
    text: [
      `Hello ${user.name},`,
      `Confirm that ${user.email} is yours to make it the email of your KanBranch account at ${publicUrl}. Open this link within ${CONFIRM_LINK_HOURS} hours:`,
      link,
      "If you didn't ask for this, ignore this email.",
    ].join("\n\n"),
  };
}

/** `link`, a Better Auth link, leading to `page` once opened. */
export function leadingTo(link: string, page: string): string {
  const url = new URL(link);
  url.searchParams.set("callbackURL", page);
  return url.href;
}

/**
 * `link`, a Better Auth link that leads to a `callbackURL` once opened, leading to that page
 * without its query. Approving an email change and confirming the new address lead to the same
 * page; the query marks only the approval.
 */
export function withoutCallbackQuery(link: string): string {
  const url = new URL(link);
  const callback = url.searchParams.get("callbackURL");
  if (callback === null) {
    return link;
  }
  const page = new URL(callback, url);
  page.search = "";
  url.searchParams.set("callbackURL", callback.startsWith("/") ? page.pathname : page.href);
  return url.href;
}
