import nodemailer from "nodemailer";
import { env } from "../env";

const transport = env.SMTP_URL ? nodemailer.createTransport(env.SMTP_URL) : null;

export type Mail = { to: string; subject: string; text: string; html?: string };

/** Sends an email, or prints it to the console when no SMTP server is set up. */
export async function sendMail(mail: Mail) {
  if (!transport) {
    if (env.NODE_ENV === "test") return;
    console.log(
      `\n✉️  Email to ${mail.to}\n   Subject: ${mail.subject}\n   ${mail.text.replace(/\n/g, "\n   ")}\n`,
    );
    return;
  }
  await transport.sendMail({ from: env.MAIL_FROM, ...mail });
}

export function actionEmail(opts: { heading: string; body: string; action: string; url: string }) {
  const text = `${opts.heading}\n\n${opts.body}\n\n${opts.action}: ${opts.url}`;
  const html = `<div style="font-family:system-ui,sans-serif;max-width:480px;margin:auto;padding:24px;color:#191919">
  <h2 style="font-weight:600">${opts.heading}</h2>
  <p style="line-height:1.5">${opts.body}</p>
  <p><a href="${opts.url}" style="display:inline-block;background:#191919;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">${opts.action}</a></p>
  <p style="color:#888;font-size:12px">Or open this link: ${opts.url}</p>
</div>`;
  return { text, html };
}
