import type { WorkspaceRole } from "@kanbranch/core";
import { type Database, invitations, users } from "@kanbranch/db";
import { and, asc, eq, gt, lte, sql } from "drizzle-orm";
import { findMember, insertMember } from "./members";
import { singleRow } from "./rows";
import { lockWorkspace } from "./workspaces";

export type InvitationRow = typeof invitations.$inferSelect;

/** How long an invitation lets the person it was sent to in. */
export const INVITATION_DAYS = 30;

const EXPIRES_AT = sql`now() + make_interval(days => ${INVITATION_DAYS})`;
const IS_OPEN = gt(invitations.expiresAt, sql`now()`);

/** The workspace's invitations nobody answered and that still work, oldest first. */
export async function listInvitations(db: Database, workspaceId: string): Promise<InvitationRow[]> {
  return db
    .select()
    .from(invitations)
    .where(and(eq(invitations.workspaceId, workspaceId), IS_OPEN))
    .orderBy(asc(invitations.id));
}

/** The invitations of `email` that still work, to any workspace. */
export async function listInvitationsOf(db: Database, email: string): Promise<InvitationRow[]> {
  return db
    .select()
    .from(invitations)
    .where(and(eq(invitations.email, email.toLowerCase()), IS_OPEN));
}

export async function findInvitation(
  db: Database,
  workspaceId: string,
  id: string,
): Promise<InvitationRow | undefined> {
  const [row] = await db
    .select()
    .from(invitations)
    .where(and(eq(invitations.workspaceId, workspaceId), eq(invitations.id, id), IS_OPEN));
  return row;
}

/**
 * Invites `email`, or renews the invitation it has, with this role. Forgets the workspace's
 * expired ones.
 */
export async function saveInvitation(
  db: Database,
  values: { workspaceId: string; email: string; role: WorkspaceRole; createdBy: string },
): Promise<InvitationRow> {
  await db
    .delete(invitations)
    .where(
      and(eq(invitations.workspaceId, values.workspaceId), lte(invitations.expiresAt, sql`now()`)),
    );
  const { role, createdBy } = values;
  const renewed = { role, createdBy, sentAt: sql`now()`, expiresAt: EXPIRES_AT };
  return singleRow(
    await db
      .insert(invitations)
      .values({ ...values, ...renewed, email: values.email.toLowerCase() })
      .onConflictDoUpdate({ target: [invitations.workspaceId, invitations.email], set: renewed })
      .returning(),
    "Invitation insert",
  );
}

export async function updateInvitationRole(
  db: Database,
  id: string,
  role: WorkspaceRole,
): Promise<void> {
  await db.update(invitations).set({ role }).where(eq(invitations.id, id));
}

export async function deleteInvitation(db: Database, id: string): Promise<void> {
  await db.delete(invitations).where(eq(invitations.id, id));
}

/** Cancels the invitations to the workspace that the user sent. */
export async function deleteInvitationsBy(
  db: Database,
  workspaceId: string,
  userId: string,
): Promise<void> {
  await db
    .delete(invitations)
    .where(and(eq(invitations.workspaceId, workspaceId), eq(invitations.createdBy, userId)));
}

/** Forgets the workspace's invitation of `email`, if any, as when they were added. */
export async function forgetInvitation(
  db: Database,
  workspaceId: string,
  email: string,
): Promise<void> {
  await db
    .delete(invitations)
    .where(
      and(eq(invitations.workspaceId, workspaceId), eq(invitations.email, email.toLowerCase())),
    );
}

/**
 * Makes the user a member of every workspace their email is invited to. Does nothing while the
 * email is unconfirmed, as anyone can sign up with any address.
 */
export async function acceptInvitations(db: Database, userId: string): Promise<void> {
  const open = await db
    .select({ id: invitations.id, workspaceId: invitations.workspaceId })
    .from(invitations)
    .innerJoin(users, eq(users.email, invitations.email))
    .where(and(eq(users.id, userId), eq(users.emailVerified, true), IS_OPEN));
  for (const { id, workspaceId } of open) {
    await db.transaction(async (tx) => {
      await lockWorkspace(tx, workspaceId);
      // Read again under the lock, as it may have been canceled or changed meanwhile.
      const [invitation] = await tx
        .delete(invitations)
        .where(eq(invitations.id, id))
        .returning({ role: invitations.role });
      if (invitation !== undefined && (await findMember(tx, workspaceId, userId)) === undefined) {
        await insertMember(tx, { workspaceId, userId, role: invitation.role });
      }
    });
  }
}
