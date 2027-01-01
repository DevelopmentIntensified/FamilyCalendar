#!/usr/bin/env node
// Self-hosted replacement for the Vercel crons in vercel.json.
//
// Runs next to the app (the `cron` service in docker-compose.selfhost.yml) and
// calls the same endpoints Vercel Cron calls, with the `x-cron-secret`
// header:
//   cleanup      Mondays 04:00 UTC   (retention prune)
//   tasks-sweep  daily    05:00 UTC  (recurring-task cursor sweep)
//   reminders    every 5 minutes, only when CRON_REMINDERS=1 (server-side web
//                push; needs VAPID keys. Off by default: the web app schedules
//                reminders in the open tab and Android uses local alarms.)
//
// Env: CRON_SECRET (required), CRON_BASE_URL (default http://app:3000),
//      CRON_REMINDERS (default off).
// Keep this in step with vercel.json `crons`.

const secret = process.env.CRON_SECRET;
const base = (process.env.CRON_BASE_URL || 'http://app:3000').replace(/\/$/, '');
if (!secret) {
	console.error('selfhost-cron: CRON_SECRET is not set');
	process.exit(1);
}

/** @type {{ name: string; path: string; due: (d: Date) => boolean }[]} */
const jobs = [
	{
		name: 'cleanup',
		path: '/api/cron/cleanup',
		due: (d) => d.getUTCDay() === 1 && d.getUTCHours() === 4 && d.getUTCMinutes() === 0
	},
	{
		name: 'tasks-sweep',
		path: '/api/cron/tasks-sweep',
		due: (d) => d.getUTCHours() === 5 && d.getUTCMinutes() === 0
	}
];
if (process.env.CRON_REMINDERS === '1') {
	jobs.push({
		name: 'reminders',
		path: '/api/cron/reminders',
		due: (d) => d.getUTCMinutes() % 5 === 0
	});
}

async function run(job) {
	try {
		const res = await fetch(base + job.path, {
			method: 'POST',
			// x-cron-secret, not Authorization: the request pipeline treats any Bearer
			// header on /api/* as a personal API token and 401s a CRON_SECRET there.
			headers: { 'x-cron-secret': secret },
			signal: AbortSignal.timeout(120_000)
		});
		console.log(`selfhost-cron: ${job.name} -> ${res.status} ${(await res.text()).slice(0, 200)}`);
	} catch (error) {
		console.error(`selfhost-cron: ${job.name} failed:`, error instanceof Error ? error.message : error);
	}
}

console.log(`selfhost-cron: started, jobs: ${jobs.map((j) => j.name).join(', ')}`);
let lastMinute = -1;
setInterval(() => {
	const now = new Date();
	const minute = Math.floor(now.getTime() / 60_000);
	if (minute === lastMinute) return;
	lastMinute = minute;
	for (const job of jobs) if (job.due(now)) void run(job);
}, 15_000);
