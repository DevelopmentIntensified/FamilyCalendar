import { describe, expect, it } from 'vitest';
import { createSmtpMailer } from './smtpMailer.server';

const config = {
	host: 'smtp.test',
	port: 587,
	secure: false,
	user: null,
	password: null,
	from: 'noreply@planz.test'
};

describe('createSmtpMailer', () => {
	it('sends with the default sender and optional fields', async () => {
		const sent: unknown[] = [];
		const mailer = createSmtpMailer(config, { sendMail: async (m) => void sent.push(m) });
		await mailer.send({ to: 'a@x.test', subject: 'Hi', html: '<p>Hi</p>', replyTo: 'r@x.test' });
		expect(sent).toEqual([
			{
				from: 'noreply@planz.test',
				to: 'a@x.test',
				subject: 'Hi',
				html: '<p>Hi</p>',
				replyTo: 'r@x.test'
			}
		]);
	});

	it('rejects with a readable message when the server refuses', async () => {
		const mailer = createSmtpMailer(config, {
			sendMail: async () => {
				throw new Error('550 no relay');
			}
		});
		await expect(mailer.send({ to: 'a@x.test', subject: 's', html: 'h' })).rejects.toThrow(
			'SMTP server rejected the email: 550 no relay'
		);
	});
});
