import { describe, expect, it } from "vitest";
import { logMailer } from "./mail";
import { fakeLog } from "./testing";

describe("logMailer", () => {
  it("logs each email with its address, subject and text, for whoever runs the server", async () => {
    const log = fakeLog();
    const mail = { to: "ada@example.com", subject: "Reset your password", text: "Open the link." };

    await logMailer(log).send(mail);

    expect(log.info).toHaveBeenCalledExactlyOnceWith(
      "Email not sent, as SMTP_URL is not set: Reset your password",
      mail,
    );
  });
});
