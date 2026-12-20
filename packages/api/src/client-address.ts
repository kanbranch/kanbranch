import type { HttpBindings } from "@hono/node-server";
import type { Context } from "hono";

/**
 * The header the API gives Better Auth each request's client address in, over any value the
 * client sent. Better Auth limits sign-in attempts per address and records it on sessions.
 */
export const CLIENT_ADDRESS_HEADER = "x-kanbranch-client-address";

/**
 * Finds the address of the client behind a request that came through `proxyHops` proxies, each
 * adding the address it got the request from to `X-Forwarded-For`: the entry `proxyHops` from
 * its right. Entries further left come from the client, who can write anything there, so they
 * count only when the header has fewer entries than proxies. Without proxies, or without the
 * header, the client is the connection's peer.
 *
 * Returns a function of a request's `X-Forwarded-For` and peer address. It warns once, through
 * `warn`, when a connection comes without the header while proxies should add it, as every
 * client would then share the proxy's address and its limits.
 */
export function clientAddresses(
  proxyHops: number,
  warn: (message: string) => void = console.warn,
): (forwardedFor: string | undefined, peer: string | undefined) => string | undefined {
  let warned = false;
  return (forwardedFor, peer) => {
    if (proxyHops === 0) {
      return peer;
    }
    const hops = (forwardedFor ?? "")
      .split(",")
      .map((entry) => entry.trim())
      .filter((entry) => entry !== "");
    if (hops.length === 0 && peer !== undefined && !warned) {
      warned = true;
      warn(
        `PROXY_HOPS is ${proxyHops}, but a request from ${peer} came without X-Forwarded-For. ` +
          "Have the proxy set it, or set PROXY_HOPS to 0 if clients reach KanBranch directly.",
      );
    }
    return hops.at(-proxyHops) ?? hops[0] ?? peer;
  };
}

/** The address of the connection a request came on, when Node's server took it. */
export function peerAddress(c: Context): string | undefined {
  const bindings = c.env as Partial<HttpBindings> | undefined;
  return bindings?.incoming?.socket.remoteAddress;
}

/** `request` with `address` in `CLIENT_ADDRESS_HEADER`, or without that header when unknown. */
export function withClientAddress(request: Request, address: string | undefined): Request {
  const headers = new Headers(request.headers);
  headers.delete(CLIENT_ADDRESS_HEADER);
  if (address !== undefined) {
    headers.set(CLIENT_ADDRESS_HEADER, address);
  }
  return new Request(request, { headers });
}
