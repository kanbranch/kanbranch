/**
 * Where to go after signing in: `target` if it is a path in this app, else the home page.
 * Refusing anything else keeps a crafted sign-in link from sending people to another site.
 */
export function safeRedirect(target: string | undefined): string {
  if (target === undefined || !target.startsWith("/") || /^\/[/\\]/.test(target)) {
    return "/";
  }
  return target;
}
