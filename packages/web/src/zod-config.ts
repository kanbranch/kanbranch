import { config } from "zod";

// Zod compiles object parsers with `new Function`, which the server's Content-Security-Policy
// forbids; even its check for that is reported as a violation. main.tsx imports this module
// first, so it runs before any other module parses.
config({ jitless: true });
