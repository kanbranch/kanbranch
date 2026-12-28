/** The longest name an account may have, as long as any other name. */
export const MAX_ACCOUNT_NAME_LENGTH = 200;

/** Line breaks of every kind, tabs and other characters that show nothing. */
const CONTROL_CHARACTERS = /[\p{Cc}\p{Zl}\p{Zp}]+/u;

/**
 * What keeps `name` from being an account's, worded for whoever wrote it, or undefined when it may
 * be. Names go into emails and lists, so they are short and on one line.
 */
export function accountNameProblem(name: string): string | undefined {
  if (name.trim() === "") {
    return "Write a name.";
  }
  if (name.trim().length > MAX_ACCOUNT_NAME_LENGTH) {
    return `Keep your name to ${MAX_ACCOUNT_NAME_LENGTH} characters.`;
  }
  return CONTROL_CHARACTERS.test(name.trim()) ? "Keep your name on one line." : undefined;
}

/** `name` made to fit an account, for names their owner can't correct, such as a provider's. */
export function fittingAccountName(name: string): string {
  return name.split(CONTROL_CHARACTERS).join(" ").trim().slice(0, MAX_ACCOUNT_NAME_LENGTH).trim();
}
