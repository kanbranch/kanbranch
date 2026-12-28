import { createDatabase, users } from "@kanbranch/db";
import { eq } from "drizzle-orm";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDemoBoard } from "./demo-board";
import { type InProcessClient, SignInError, signIn, signUp } from "./in-process-client";

/** Development only: anyone who reads this file can sign in as the demo user. */
const DEMO_USER = { name: "Demo", email: "demo@kanbranch.com", password: "kanbranch-demo" };

const config = loadConfig(process.env);
const connection = createDatabase(config.databaseUrl);
try {
  const app = createApp({
    db: connection.db,
    // Nobody invites the demo user, nor confirms their address before the first sign-in.
    auth: { ...config.auth, signUps: "open", emailConfirmation: "optional" },
    // Their address is made up: there is no one to email.
    mailer: { send: async () => {} },
  });
  const client = await demoUserClient(app);
  await connection.db
    .update(users)
    .set({ emailVerified: true })
    .where(eq(users.email, DEMO_USER.email));
  const { boardId } = await createDemoBoard(client);
  console.log(
    `Created demo board ${boardId}. Start pnpm dev:api and pnpm dev:web, then sign in as ${DEMO_USER.email} with password ${DEMO_USER.password}.`,
  );
} finally {
  await connection.close();
}

/** Signs in as the demo user, signing them up on the first run. */
async function demoUserClient(app: ReturnType<typeof createApp>): Promise<InProcessClient> {
  try {
    return await signIn(app, DEMO_USER);
  } catch (error) {
    if (error instanceof SignInError && error.status === 401) {
      return signUp(app, DEMO_USER);
    }
    throw error;
  }
}
