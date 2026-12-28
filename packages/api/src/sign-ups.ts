import { createHmac, timingSafeEqual } from "node:crypto";
import type { Database } from "@kanbranch/db";
import { listInvitationsOf } from "./store/invitations";
import { hasPeople } from "./store/users";

/**
 * Who may make an account with an email and a password: anyone, or only people invited to a
 * workspace. Whom an OIDC provider lets in is the provider's to say.
 */
export const SIGN_UP_POLICIES = ["open", "invited"] as const;
export type SignUpPolicy = (typeof SIGN_UP_POLICIES)[number];

/** The header a sign-up carries its invitation's code in, which the web app takes from the link. */
export const INVITATION_HEADER = "X-Invitation";

/**
 * The policy in effect. A server without people takes its first as if open, since nobody could
 * invite them.
 */
export async function signUpPolicyNow(db: Database, policy: SignUpPolicy): Promise<SignUpPolicy> {
  return policy === "open" || !(await hasPeople(db)) ? "open" : "invited";
}

/**
 * The code in the link an invitation is emailed with. Only its address gets it, so whoever has it
 * reads that mailbox; whoever invites them never sees it. Derived from the invitation and the
 * server's secret, it works until the invitation is gone or expires.
 */
export function invitationCode(invitationId: string, secret: string): string {
  return createHmac("sha256", secret).update(`invitation:${invitationId}`).digest("base64url");
}

/** Whether `code` comes from an invitation of `email` that still works. */
export async function isInvited(
  db: Database,
  { email, code, secret }: { email: string; code: string; secret: string },
): Promise<boolean> {
  const given = Buffer.from(code);
  const invitations = await listInvitationsOf(db, email);
  return invitations.some(({ id }) => {
    const expected = Buffer.from(invitationCode(id, secret));
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}
