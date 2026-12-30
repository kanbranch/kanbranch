import { createHash, createHmac } from "node:crypto";
import { accounts, type Database, sessions, users, verifications } from "@kanbranch/db";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import {
  APIError,
  createAuthMiddleware,
  getSessionFromCtx,
  sendVerificationEmailFn,
} from "better-auth/api";
import { verifyJWT } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import { accountNameProblem } from "./account-name";
import {
  alreadySignedUpMail,
  approveEmailChangeMail,
  CONFIRM_LINK_HOURS,
  confirmEmailMail,
  confirmNewEmailMail,
  leadingTo,
  passwordResetMail,
  RESET_LINK_MINUTES,
  withoutCallbackQuery,
} from "./auth-mails";
import { CLIENT_ADDRESS_HEADER } from "./client-address";
import { EMAIL_TOKEN_HEADER, type EmailConfirmation } from "./email-confirmation";
import { GrowingWait } from "./growing-wait";
import type { Logger } from "./log";
import { type Mailer, sendInBackground } from "./mail";
import { type OidcSettings, oidcSignIn } from "./oidc";
import {
  hashPassword,
  isOutdatedHash,
  PASSWORD_SCRYPT,
  type ScryptSettings,
  verifyPassword,
} from "./password-hash";
import { isSameSecret } from "./same-secret";
import { INVITATION_HEADER, isInvited, type SignUpPolicy, signUpPolicyNow } from "./sign-ups";
import { isUserWithoutSignIn } from "./store/agents";
import { acceptInvitations } from "./store/invitations";

/** Where Better Auth's endpoints live: sign-up, sign-in, sign-out, sessions, password resets. */
export const AUTH_PREFIX = "/api/auth";

const COOKIE_PREFIX = "kanbranch";

/** Name of the session cookie; Better Auth prepends `__Secure-` over HTTPS. */
export const SESSION_COOKIE = `${COOKIE_PREFIX}.session_token`;

/** The web app's page that says whether a link confirmed an address. */
const CONFIRM_EMAIL_PATH = "/confirm-email";

/** Better Auth's endpoint that emailed links to confirm an address or approve changing it open. */
const VERIFY_EMAIL_PATH = "/verify-email";

/** Better Auth's endpoint that makes an account with an email and a password. */
const SIGN_UP_PATH = "/sign-up/email";

const PASSWORD_SIGN_IN_PATH = "/sign-in/email";

/** The cookie a browser keeps that signed in with a password before. */
const KNOWN_BROWSER_COOKIE = "known_browser";
const KNOWN_BROWSER_SECONDS = 365 * 24 * 60 * 60;

/** What the confirmation page is told when nobody is signed in, or someone else is. */
const SIGN_IN_FIRST = "SIGN_IN_FIRST";
const INVALID_USER = "INVALID_USER";

/** The web app's page for signing in, which words the `error` it is given. */
const SIGN_IN_PATH = "/sign-in";

const NO_PROVIDER_TOKENS = { accessToken: null, refreshToken: null, idToken: null };

/** What Better Auth looks password reset tokens up by, followed by the token. */
const RESET_TOKEN_PREFIX = "reset-password:";

/**
 * What the rows of password reset tokens are named, followed by the token's hash. It must differ
 * from `RESET_TOKEN_PREFIX`: Better Auth also looks for a token as it was sent, so a hash read
 * from the database would otherwise work as one.
 */
const HASHED_RESET_TOKEN_PREFIX = "hashed-reset-password:";

/** What Better Auth's hooks get. */
type SignInContext = Parameters<typeof sendVerificationEmailFn>[0];

export interface AuthSettings {
  /** Signs session cookies. At least 32 random characters; changing it signs everyone out. */
  readonly secret: string;
  /**
   * The URL people open the app at. Better Auth trusts requests from its origin and builds
   * links with it. Behind a proxy in development, that is the web dev server.
   */
  readonly publicUrl: string;
  /**
   * Whether to limit requests per client address: 3 sign-ins, sign-ups or password changes in 10
   * seconds, 3 emailed links in a minute. Defaults to on in production only.
   */
  readonly rateLimit?: boolean;
  /** A provider people may sign in through, besides an email and a password. */
  readonly oidc?: OidcSettings | undefined;
  /** Who may make an account with an email and a password. Defaults to `open`: anyone. */
  readonly signUps?: SignUpPolicy | undefined;
  /** Whether signing in with a password takes a confirmed email. Defaults to `optional`: no. */
  readonly emailConfirmation?: EmailConfirmation | undefined;
  /** What password hashes cost. Defaults to `PASSWORD_SCRYPT`; tests take less. */
  readonly passwordScrypt?: ScryptSettings;
}

/**
 * Better Auth on our database: users sign up and in with an email and a password, and get
 * a session cookie that `/api/v1` accepts. `mailer` sends each new account a link to confirm
 * its email, which it needs before others can add it to their workspaces, and links to reset a
 * forgotten password, which sign the account out everywhere once used.
 *
 * With `oidc`, people sign in through that provider too. An address it says is verified counts as
 * confirmed, any other gets the link. A person with an account under the same email joins the two
 * only when both sides confirmed it, since anyone can claim an address they don't own. None of
 * the provider's tokens are kept.
 *
 * With `signUps` as `invited`, signing up with an email and a password takes the code from an
 * invitation's link and the address it was sent to. The address alone isn't enough, as anyone may
 * know who is invited. People from the provider need none.
 *
 * With `emailConfirmation` as `required`, nobody signs in with a password before confirming their
 * email, and nothing tells whether an address has an account: signing up answers the same either
 * way, emailing its owner instead, and so do a wrong password and an unconfirmed email. The link
 * then leads to a page that asks for the password, since nobody is signed in yet: opening it isn't
 * enough, as whoever signed up may not own the address.
 *
 * Agents and the authors of imports get no reset link and no account of any kind, so nobody ever
 * signs in as one.
 *
 * People change their name, password and email. A confirmed email changes once its owner approves
 * the change from a link sent there, then confirms the new address from a link sent to it, which
 * leads to the page the change named without its query, so that page can tell the two apart. An
 * unconfirmed one changes at once, and the new address gets a link to confirm it.
 *
 * Names are short and on one line, however they arrive, and emails to addresses nobody confirmed
 * leave them out: otherwise anyone could have the server send strangers a text of their own.
 *
 * Those links only work in a browser signed in to the account they are for. Anyone can sign up with
 * an address they don't own, so its owner opening the link must not confirm it for them. An owner
 * who finds their address taken resets its password, which signs the other person out.
 *
 * Wrong passwords for one address, with or without an account, make the next try wait longer and
 * longer, wherever they come from (`GrowingWait`). Browsers that signed in to the account before
 * are known by a cookie and wait apart from the others, so guesses don't keep its owner out.
 *
 * It takes each request's client address, which its limits count by, from
 * `CLIENT_ADDRESS_HEADER` alone, which the app sets.
 *
 * Confirming an email, or signing in with a confirmed one, makes the account a member of the
 * workspaces the address is invited to.
 *
 * Password hashes made with other settings than `passwordScrypt` keep working, and are made again
 * with it as people sign in.
 *
 * Password reset tokens, and the state of sign-ins through the provider, are stored under hashes,
 * so reading the database gives nobody a working one.
 *
 * Ids come from Postgres (`uuidv7()`), like every other row. Better Auth logs to `log`, as
 * does a failure to send an email.
 */
export function createAuth(
  db: Database,
  {
    secret,
    publicUrl,
    rateLimit,
    oidc,
    signUps = "open",
    emailConfirmation = "optional",
    passwordScrypt = PASSWORD_SCRYPT,
  }: AuthSettings,
  mailer: Mailer,
  log: Logger,
) {
  /** Never stops a sign-in: the next one tries again. */
  async function joinInvited(userId: string): Promise<void> {
    try {
      await acceptInvitations(db, userId);
    } catch (error) {
      log.error("Could not accept someone's invitations", { userId, error });
    }
  }

  /**
   * Whether a password is the one an account's hash was made from. An outdated hash is made again
   * when it is. The new one is made beside the check, right or wrong, so checking takes as long as
   * for any other address, with or without an account.
   */
  async function checkPassword(hash: string, password: string): Promise<boolean> {
    if (!isOutdatedHash(hash, passwordScrypt)) {
      return verifyPassword(hash, password);
    }
    const [matches, renewed] = await Promise.all([
      verifyPassword(hash, password),
      hashPassword(password, passwordScrypt),
    ]);
    if (matches) {
      try {
        // Found by its hash, whose salt is its own, so a password changed meanwhile stays.
        await db.update(accounts).set({ password: renewed }).where(eq(accounts.password, hash));
      } catch (error) {
        // The old one still works, and the next sign-in tries again.
        log.error("Could not renew a password's hash", { error });
      }
    }
    return matches;
  }

  const passwordWaits = new GrowingWait();
  const needsConfirmedEmail = emailConfirmation === "required";

  /** What a browser that signed in as `email` keeps in its cookie. */
  function knownBrowserMark(email: string): string {
    return createHmac("sha256", secret).update(`known-browser:${email}`).digest("base64url");
  }

  /**
   * What wrong passwords for `email` count under, from a browser with this cookie, or undefined
   * when they aren't worth counting, as no account has such an email.
   */
  function passwordWaitKey(email: unknown, cookie: string | null | undefined): string | undefined {
    if (typeof email !== "string" || email.length > MAX_EMAIL_LENGTH) {
      return undefined;
    }
    const address = email.toLowerCase();
    const known = cookie ? isSameSecret(cookie, knownBrowserMark(address)) : false;
    return `${known ? "known" : "any"}:${address}`;
  }

  /** @throws APIError 429 while wrong passwords for this email ask for a wait. */
  function checkPasswordWait(key: string | undefined): void {
    const wait = key === undefined ? undefined : passwordWaits.try(key);
    if (wait !== undefined) {
      const seconds = Math.ceil(wait / 1000);
      throw new APIError("TOO_MANY_REQUESTS", {
        message: `Too many wrong passwords for this email. Try again in ${seconds === 1 ? "a second" : `${seconds} seconds`}, or reset your password.`,
        code: "TOO_MANY_WRONG_PASSWORDS",
      });
    }
  }

  /**
   * Before a password sign-in to an account with an unconfirmed email: confirms it, given the
   * token of its link and the right password, or else refuses, with a new link for whoever knows
   * the password. Better Auth would refuse with a status of its own, which tells the account is
   * there. It checks the password once either way, as for any other address, so the time taken
   * tells nothing.
   *
   * @throws APIError 401 when the email stays unconfirmed.
   */
  async function checkConfirmed(ctx: SignInContext): Promise<void> {
    const { email, password } = ctx.body ?? {};
    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      password.length > MAX_PASSWORD_LENGTH
    ) {
      return;
    }
    const { internalAdapter, password: passwords } = ctx.context;
    const found = await internalAdapter.findUserByEmail(email.toLowerCase(), {
      includeAccounts: true,
    });
    const hash = found?.accounts.find(({ providerId }) => providerId === "credential")?.password;
    if (!found || !hash || found.user.emailVerified) {
      return;
    }
    if (await passwords.verify({ hash, password })) {
      const claims = await verifyJWT(ctx.headers?.get(EMAIL_TOKEN_HEADER) ?? "", secret);
      if (
        claims !== null &&
        confirmsEmail(claims) &&
        claims.userId === found.user.id &&
        claims.email === found.user.email
      ) {
        await internalAdapter.updateUser(found.user.id, { emailVerified: true });
        return;
      }
      await sendVerificationEmailFn(ctx, found.user);
    }
    throw signInRefused();
  }

  /** @throws APIError 403 when only invited people may sign up and this isn't one. */
  async function checkSignUp(email: unknown, code: string | null | undefined): Promise<void> {
    if ((await signUpPolicyNow(db, signUps)) === "open") {
      return;
    }
    // The same whether or not the address is invited or has an account.
    if (typeof email !== "string" || !code || !(await isInvited(db, { email, code, secret }))) {
      throw new APIError("FORBIDDEN", {
        message:
          "Only invited people can create an account here. Open the link in your invitation, and use the address it was sent to.",
        code: "INVITATION_NEEDED",
      });
    }
  }

  return betterAuth({
    appName: "KanBranch",
    baseURL: publicUrl,
    basePath: AUTH_PREFIX,
    secret,
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: { user: users, session: sessions, account: accounts, verification: verifications },
    }),
    emailAndPassword: {
      enabled: true,
      resetPasswordTokenExpiresIn: RESET_LINK_MINUTES * 60,
      revokeSessionsOnPasswordReset: true,
      password: {
        hash: (password) => hashPassword(password, passwordScrypt),
        verify: ({ hash, password }) => checkPassword(hash, password),
      },
      requireEmailVerification: needsConfirmedEmail,
      // Better Auth only runs it where a confirmed email is required.
      onExistingUserSignUp: async ({ user }) => {
        if (!(await isUserWithoutSignIn(db, user.id))) {
          sendInBackground(mailer, log, alreadySignedUpMail(user.email, publicUrl));
        }
      },
      sendResetPassword: async ({ user, url }) => {
        sendInBackground(mailer, log, passwordResetMail(user, url, publicUrl));
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      expiresIn: CONFIRM_LINK_HOURS * 60 * 60,
      sendVerificationEmail: async ({ user, url }) => {
        // A confirmed account only gets this link for a new address, once it approved the change.
        const mail = user.emailVerified
          ? confirmNewEmailMail(user.email, withoutCallbackQuery(url), publicUrl)
          : confirmEmailMail(
              user.email,
              leadingTo(url, new URL(CONFIRM_EMAIL_PATH, publicUrl).href),
              publicUrl,
              { required: needsConfirmedEmail },
            );
        sendInBackground(mailer, log, mail);
      },
    },
    verification: {
      storeIdentifier: {
        default: "hashed",
        overrides: { [RESET_TOKEN_PREFIX]: { hash: async (id) => hashedResetToken(id) } },
      },
    },
    user: {
      changeEmail: {
        enabled: true,
        // An unconfirmed address vouches for nothing, so it is replaced at once.
        updateEmailWithoutVerification: true,
        sendChangeEmailConfirmation: async ({ user, newEmail, url }) => {
          sendInBackground(mailer, log, approveEmailChangeMail(user, newEmail, url, publicUrl));
        },
      },
    },
    account: { updateAccountOnSignIn: false },
    hooks: {
      after: createAuthMiddleware(async (ctx) => {
        if (needsConfirmedEmail && ctx.path === PASSWORD_SIGN_IN_PATH) {
          const { returned } = ctx.context;
          if (returned instanceof APIError && returned.body?.code === WRONG_PASSWORD_CODE) {
            throw signInRefused();
          }
        }
        if (needsConfirmedEmail && ctx.path === SIGN_UP_PATH) {
          // Better Auth makes up a user for an address with an account, which shows by its id.
          return ctx.context.returned instanceof APIError
            ? undefined
            : ctx.json({ token: null, user: null });
        }
        const signedIn = ctx.context.newSession;
        if (!signedIn || (ctx.path !== PASSWORD_SIGN_IN_PATH && ctx.path !== SIGN_UP_PATH)) {
          return;
        }
        const email = signedIn.user.email.toLowerCase();
        const { name, attributes } = ctx.context.createAuthCookie(KNOWN_BROWSER_COOKIE, {
          maxAge: KNOWN_BROWSER_SECONDS,
        });
        const key = passwordWaitKey(email, ctx.getCookie(name));
        if (key !== undefined) {
          passwordWaits.succeed(key);
        }
        ctx.setCookie(name, knownBrowserMark(email), attributes);
      }),
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === PASSWORD_SIGN_IN_PATH) {
          const { name } = ctx.context.createAuthCookie(KNOWN_BROWSER_COOKIE);
          checkPasswordWait(passwordWaitKey(ctx.body?.email, ctx.getCookie(name)));
          if (needsConfirmedEmail) {
            await checkConfirmed(ctx);
          }
          return;
        }
        if (ctx.path === SIGN_UP_PATH) {
          await checkSignUp(ctx.body?.email, ctx.headers?.get(INVITATION_HEADER));
          // Checked before looking for an account, so a bad name doesn't tell whether there is one.
          if (typeof ctx.body?.name === "string") {
            withCheckedName({ name: ctx.body.name });
          }
          return;
        }
        if (ctx.path !== VERIFY_EMAIL_PATH) {
          return;
        }
        const claims = await verifyJWT(String(ctx.query?.token), secret);
        // Better Auth words what is wrong with a token itself.
        if (claims === null) {
          return;
        }
        const session = await getSessionFromCtx(ctx);
        if (session !== null && session.user.id === claims.userId) {
          return;
        }
        // Never to the link's own `callbackURL`, which nothing has checked yet.
        const page = new URL(CONFIRM_EMAIL_PATH, publicUrl);
        if (claims.requestType === "change-email-confirmation") {
          page.searchParams.set("change", "approved");
        }
        if (session === null && needsConfirmedEmail && confirmsEmail(claims)) {
          page.searchParams.set("token", String(ctx.query?.token));
          page.searchParams.set("email", claims.email);
        } else {
          page.searchParams.set("error", session === null ? SIGN_IN_FIRST : INVALID_USER);
        }
        throw ctx.redirect(page.href);
      }),
    },
    databaseHooks: {
      user: {
        create: { before: async (user) => ({ data: withCheckedName(user) }) },
        update: {
          before: async (changes) => ({ data: withCheckedName(changes) }),
          after: (user) => joinInvited(user.id),
        },
      },
      session: { create: { after: (session) => joinInvited(session.userId) } },
      account: {
        create: {
          before: async (account) =>
            !(await isUserWithoutSignIn(db, account.userId)) && {
              data: { ...account, ...NO_PROVIDER_TOKENS },
            },
        },
        update: { before: async () => ({ data: NO_PROVIDER_TOKENS }) },
      },
      verification: {
        create: {
          // Better Auth answers as if it sent a link, so this tells nobody who can't sign in.
          before: async ({ identifier, value }) =>
            !(
              identifier.startsWith(HASHED_RESET_TOKEN_PREFIX) &&
              (await isUserWithoutSignIn(db, value))
            ),
        },
      },
    },
    plugins: oidc === undefined ? [] : [oidcSignIn(oidc)],
    // Where a sign-in through the provider ends when it can't tell which page started it.
    onAPIError: { errorURL: new URL(SIGN_IN_PATH, publicUrl).href },
    // Kept in memory, which holds as long as one server process answers for KanBranch.
    rateLimit: { enabled: rateLimit },
    advanced: {
      cookiePrefix: COOKIE_PREFIX,
      ipAddress: { ipAddressHeaders: [CLIENT_ADDRESS_HEADER] },
      database: { generateId: "uuid" },
    },
    telemetry: { enabled: false },
    logger: {
      log: (level, message, ...details: unknown[]) => {
        log[level === "debug" ? "info" : level](
          `Better Auth: ${message}`,
          details.length === 0 ? {} : { details },
        );
      },
    },
  });
}

/** What a password reset token's row is named. Tokens are random, so a plain hash is enough. */
function hashedResetToken(identifier: string): string {
  const hash = createHash("sha256").update(identifier).digest("base64url");
  return `${HASHED_RESET_TOKEN_PREFIX}${hash}`;
}

/** What the token of a link that confirms an account's own address says. */
interface ConfirmationClaims {
  readonly email: string;
  readonly userId: string;
}

/** Whether a token's claims are of a link that confirms an address, not one that changes it. */
function confirmsEmail<Claims extends object>(
  claims: Claims,
): claims is Claims & ConfirmationClaims {
  return (
    "email" in claims &&
    typeof claims.email === "string" &&
    "userId" in claims &&
    typeof claims.userId === "string" &&
    !("updateTo" in claims) &&
    !("requestType" in claims)
  );
}

const WRONG_PASSWORD_CODE = "INVALID_EMAIL_OR_PASSWORD";

/**
 * Refuses a sign-in the same whether the password is wrong or the email isn't confirmed:
 * otherwise signing up and then in would tell whether the address had an account before.
 */
function signInRefused(): APIError {
  return new APIError("UNAUTHORIZED", {
    message:
      "Wrong email or password, or an email you haven't confirmed yet. If it is the last, we just sent you a new link.",
    code: WRONG_PASSWORD_CODE,
  });
}

/** Better Auth's default. */
const MAX_PASSWORD_LENGTH = 128;

/** The longest an email address may be. */
const MAX_EMAIL_LENGTH = 320;

/**
 * What is about to be written to a user, with its name, if any, trimmed.
 *
 * @throws APIError 400 when an account can't have that name.
 */
function withCheckedName<Values extends { name?: string | undefined }>(values: Values): Values {
  if (values.name === undefined) {
    return values;
  }
  const problem = accountNameProblem(values.name);
  if (problem !== undefined) {
    throw new APIError("BAD_REQUEST", { message: problem, code: "INVALID_NAME" });
  }
  return { ...values, name: values.name.trim() };
}

export type Auth = ReturnType<typeof createAuth>;
