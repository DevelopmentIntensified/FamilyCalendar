/**
 * `Mailer` over plain SMTP (nodemailer), for the self-hosted profile where no
 * cloud mail API is available. Config is a parameter, never `process.env`
 * (rule R6): src/lib/app reads `SMTP_*` and builds this adapter.
 *
 * Doc: src/lib/kernel/README.md#mail
 */
import nodemailer from 'nodemailer';
import type { Mailer, MailMessage } from './mailer';

export type SmtpMailerConfig = {
	readonly host: string;
	readonly port: number;
	/** true = implicit TLS (port 465); false = STARTTLS when offered. */
	readonly secure: boolean;
	readonly user: string | null;
	readonly password: string | null;
	/** Default sender when a message omits `from` (`NOREPLYEMAIL`). */
	readonly from: string;
};

/** The slice of a nodemailer transport this adapter uses (tests inject a fake). */
export type SmtpTransport = {
	sendMail(message: {
		from: string;
		to: string;
		subject: string;
		html: string;
		text?: string;
		replyTo?: string;
	}): Promise<unknown>;
};

export function createSmtpMailer(
	config: SmtpMailerConfig,
	transport: SmtpTransport = nodemailer.createTransport({
		host: config.host,
		port: config.port,
		secure: config.secure,
		auth: config.user ? { user: config.user, pass: config.password ?? '' } : undefined
	})
): Mailer {
	return {
		async send(message: MailMessage): Promise<void> {
			try {
				await transport.sendMail({
					from: message.from ?? config.from,
					to: message.to,
					subject: message.subject,
					html: message.html,
					...(message.text !== undefined ? { text: message.text } : {}),
					...(message.replyTo !== undefined ? { replyTo: message.replyTo } : {})
				});
			} catch (error) {
				const detail = error instanceof Error ? error.message : String(error);
				throw new Error(`SMTP server rejected the email: ${detail}`);
			}
		}
	};
}
