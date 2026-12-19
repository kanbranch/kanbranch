import { createTransport } from "nodemailer";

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
 * For servers without SMTP: each email goes to the log instead, where whoever runs the server
 * can read it and pass a link on, so people can still reset their passwords.
 */
export const logMailer: Mailer = {
  async send({ to, subject, text }) {
    console.log(`Email to ${to}, not sent as SMTP_URL is not set: ${subject}\n\n${text}\n`);
  },
};
