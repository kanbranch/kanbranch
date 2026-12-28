import type { Mail } from "./mail";

/** How long a link to reset a password works. */
export const RESET_LINK_MINUTES = 60;

/** How long a link to confirm an email works. */
export const CONFIRM_LINK_HOURS = 24;

/** Who an account email goes to. */
export interface Recipient {
  readonly name: string;
  readonly email: string;
  /** Whether the account confirmed `email`. Until then someone else may own it. */
  readonly emailVerified: boolean;
}

/**
 * The first line of an email to `user`. Anyone can sign up with any address and write what they
 * like as their name, so it names only people who confirmed theirs.
 */
function greeting({ name, emailVerified }: Recipient): string {
  return emailVerified ? `Hello ${onOneLine(name)},` : NAMELESS_GREETING;
}

const NAMELESS_GREETING = "Hello,";

/**
 * The email with the link that lets `user` choose a new password on the server at `publicUrl`,
 * which says which server it is when people use several.
 */
export function passwordResetMail(user: Recipient, link: string, publicUrl: string): Mail {
  return {
    to: user.email,
    subject: "Reset your KanBranch password",
    text: [
      greeting(user),
      `Someone asked to reset the password of your KanBranch account at ${publicUrl}. To choose a new one, open this link within ${RESET_LINK_MINUTES} minutes:`,
      link,
      "If it wasn't you, ignore this email: your password stays as it is.",
    ].join("\n\n"),
  };
}

/**
 * The email with the link that confirms `email`, which workspace owners need before they can add
 * its account, and its person to sign in where that is `required`. It doesn't name who signed up,
 * as the address may be someone else's.
 */
export function confirmEmailMail(
  email: string,
  link: string,
  publicUrl: string,
  { required = false }: { required?: boolean } = {},
): Mail {
  return {
    to: email,
    subject: "Confirm your email for KanBranch",
    text: [
      NAMELESS_GREETING,
      required
        ? `Confirm that ${email} is yours to use your account on KanBranch at ${publicUrl}. Open this link within ${CONFIRM_LINK_HOURS} hours, and sign in with your password:`
        : `Confirm that ${email} is yours, so that people can add you to their workspaces on KanBranch at ${publicUrl}. Open this link within ${CONFIRM_LINK_HOURS} hours, in a browser where you are signed in:`,
      link,
      "If you didn't create this account, ignore this email.",
    ].join("\n\n"),
  };
}

/**
 * The email to the owner of `email` when someone signs up with it though it has an account, on
 * servers that don't tell whoever signs up.
 */
export function alreadySignedUpMail(email: string, publicUrl: string): Mail {
  return {
    to: email,
    subject: "You already have a KanBranch account",
    text: [
      NAMELESS_GREETING,
      `Someone tried to create an account with ${email} on KanBranch at ${publicUrl}, but there is one already. If it was you, sign in:`,
      new URL("/sign-in", publicUrl).href,
      "If you don't know its password, choose a new one:",
      new URL("/forgot-password", publicUrl).href,
      "If it wasn't you, ignore this email: nothing changed.",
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
      greeting(user),
      `Someone asked to change the email of your KanBranch account at ${publicUrl} from ${user.email} to ${newEmail}. To approve it, open this link within ${CONFIRM_LINK_HOURS} hours, in a browser where you are signed in:`,
      link,
      `We'll then email ${newEmail} a link to confirm it, and your email changes once it is opened.`,
      "If it wasn't you, ignore this email, and change your password: your email stays as it is.",
    ].join("\n\n"),
  };
}

/**
 * The email with the link that makes `email`, a new address, an account's email. It doesn't name
 * whose, as the address may be someone else's.
 */
export function confirmNewEmailMail(email: string, link: string, publicUrl: string): Mail {
  return {
    to: email,
    subject: "Confirm your new email for KanBranch",
    text: [
      NAMELESS_GREETING,
      `Confirm that ${email} is yours to make it the email of your KanBranch account at ${publicUrl}. Open this link within ${CONFIRM_LINK_HOURS} hours, in a browser where you are signed in:`,
      link,
      "If you didn't ask for this, ignore this email.",
    ].join("\n\n"),
  };
}

/** Who invites whom, and where to. */
export interface InvitationDetails {
  readonly email: string;
  readonly workspaceName: string;
  /** The confirmed email of who invites. */
  readonly inviterEmail: string;
  /** For how many days it works. */
  readonly days: number;
  /** What lets its address sign up on servers that take only invited people. */
  readonly code: string;
}

/**
 * The email that invites someone to a workspace on the server at `publicUrl`. Its link lets them
 * sign up where only invited people may, but not join, which they do by confirming the address it was sent to. It names who invites by their email
 * alone, which they confirmed, as their name may be any text.
 */
export function invitationMail(
  { email, workspaceName, inviterEmail, days, code }: InvitationDetails,
  publicUrl: string,
): Mail {
  const link = new URL("/sign-up", publicUrl);
  link.searchParams.set("email", email);
  link.searchParams.set("invitation", code);
  return {
    to: email,
    subject: "You're invited to a workspace on KanBranch",
    text: [
      "Hello,",
      `${inviterEmail} invited you to the workspace "${onOneLine(workspaceName)}" on KanBranch at ${publicUrl}. To join it, create an account with this address:`,
      link.href,
      `Then confirm the address with the link we email you. If you have an account with it already, sign in and confirm it in Settings. The invitation works for ${days} days.`,
      "If you don't know who sent it, ignore this email.",
    ].join("\n\n"),
  };
}

/** `text` without line breaks, so a name can't pass for a paragraph of the email. */
function onOneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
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
