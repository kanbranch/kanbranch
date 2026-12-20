import { describe, expect, it, vi } from "vitest";
import { CLIENT_ADDRESS_HEADER, clientAddresses, withClientAddress } from "./client-address";

describe("clientAddresses", () => {
  it("takes the connection's peer without proxies, ignoring X-Forwarded-For", () => {
    const addressOf = clientAddresses(0, vi.fn());

    expect(addressOf("203.0.113.9", "198.51.100.1")).toBe("198.51.100.1");
    expect(addressOf(undefined, undefined)).toBeUndefined();
  });

  it("takes the address the nearest proxy saw, whatever the client wrote before it", () => {
    expect(clientAddresses(1, vi.fn())("203.0.113.9, 198.51.100.7", "172.18.0.1")).toBe(
      "198.51.100.7",
    );
    expect(clientAddresses(2, vi.fn())("1.1.1.1, 198.51.100.7,192.0.2.4", "172.18.0.1")).toBe(
      "198.51.100.7",
    );
  });

  it("takes the leftmost entry when there are fewer than proxies, and the peer without any", () => {
    const warn = vi.fn();

    expect(clientAddresses(2, warn)("198.51.100.7", "172.18.0.1")).toBe("198.51.100.7");
    expect(clientAddresses(1, warn)(" , ", "172.18.0.1")).toBe("172.18.0.1");
  });

  it("warns once when proxies should add X-Forwarded-For and a request comes without it", () => {
    const warn = vi.fn();
    const addressOf = clientAddresses(1, warn);

    addressOf(undefined, "172.18.0.1");
    addressOf(undefined, "172.18.0.1");
    addressOf(undefined, undefined);

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toContain("PROXY_HOPS is 1");
  });
});

describe("withClientAddress", () => {
  it("replaces whatever address the client sent", async () => {
    const sent = () =>
      new Request("http://127.0.0.1/api/auth/sign-in/email", {
        method: "POST",
        headers: { [CLIENT_ADDRESS_HEADER]: "1.1.1.1", "Content-Type": "application/json" },
        body: "{}",
      });

    const passed = withClientAddress(sent(), "198.51.100.7");
    expect(passed.headers.get(CLIENT_ADDRESS_HEADER)).toBe("198.51.100.7");
    expect(passed.headers.get("Content-Type")).toBe("application/json");
    expect(await passed.text()).toBe("{}");

    expect(withClientAddress(sent(), undefined).headers.has(CLIENT_ADDRESS_HEADER)).toBe(false);
  });
});
