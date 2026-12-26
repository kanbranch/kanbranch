import { createTransport } from "nodemailer";
import type { Logger } from "./log";

/** An email to one person, in plain text. */
export interface Mail {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
}

/** Sends the server's emails, such as password reset links. */
export interface Mailer {
  send(mail: Mail): Promise<void>;
}

/**
 * Sends without waiting, as the time an answer takes would otherwise tell whether an email has
 * an account. Failures are logged.
 */
export function sendInBackground(mailer: Mailer, log: Logger, mail: Mail): void {
  mailer.send(mail).catch((error: unknown) => {
    log.error(`Could not send "${mail.subject}"`, { to: mail.to, error });
  });
}

export interface SmtpSettings {
  /** The server to send through, e.g. `smtps://user:password@smtp.example.com`. */
  readonly url: string;
  /** Who the emails are from, e.g. `KanBranch <kanbranch@example.com>`. */
  readonly from: string;
}

/** Sends through an SMTP server, which delivers the mail. */
export function smtpMailer({ url, from }: SmtpSettings): Mailer {
  const transport = createTransport(url);
  return {
    async send(mail) {
      await transport.sendMail({ from, ...mail });
    },
  };
}

/**
 * For servers without SMTP: each email goes to `log` instead, with its `to`, `subject` and
 * `text`, where whoever runs the server can read it and pass a link on, so people can still
 * reset their passwords.
 */
export function logMailer(log: Logger): Mailer {
  return {
    async send({ to, subject, text }) {
      log.info(`Email not sent, as SMTP_URL is not set: ${subject}`, { to, subject, text });
    },
  };
}
