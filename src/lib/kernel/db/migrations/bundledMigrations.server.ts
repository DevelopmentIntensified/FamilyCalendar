/**
 * Bundled SQL migrations.
 *
 * These are the hand-written DDL files in `sql/migrations/`, imported as raw
 * strings so they ship inside the serverless bundle and can be replayed at
 * runtime on whatever environment the code deploys to (test or prod).
 *
 * Names are sorted by their numeric prefix (001_, 002_, ...) and applied in
 * that order by migrationRunner.server.ts. Each is idempotent (uses
 * IF NOT EXISTS) so re-runs are safe. The bundle must equal the files on disk;
 * bundledMigrations.test.ts fails otherwise, so a migration added to
 * `sql/migrations/` cannot be missing from the deployed bundle.
 *
 * Doc: src/lib/kernel/README.md#database
 */
import m0000 from '../../../../../sql/migrations/0000-baseline-tables.sql?raw';
import m001 from '../../../../../sql/migrations/001_add_ads_columns.sql?raw';
import m002 from '../../../../../sql/migrations/002_add_family_members_role.sql?raw';
import m003 from '../../../../../sql/migrations/003_create_monetization_tables.sql?raw';
import m004 from '../../../../../sql/migrations/004_add_events_all_day.sql?raw';
import m005 from '../../../../../sql/migrations/005_add_event_recurrence.sql?raw';
import m006 from '../../../../../sql/migrations/006_anonymous_accounts.sql?raw';
import m007 from '../../../../../sql/migrations/007_create_tasks.sql?raw';
import m008 from '../../../../../sql/migrations/008_add_task_tags.sql?raw';
import m009 from '../../../../../sql/migrations/009_create_bug_reports.sql?raw';
import m010 from '../../../../../sql/migrations/010_add_matched_phrase_and_cascades.sql?raw';
import m011 from '../../../../../sql/migrations/011_add_subscription_member_limits.sql?raw';
import m012 from '../../../../../sql/migrations/012_add_task_actor_mirror_visibility.sql?raw';
import m013 from '../../../../../sql/migrations/013_add_receipt_tables_and_ingest.sql?raw';
import m014 from '../../../../../sql/migrations/014_add_events_calendar_index.sql?raw';
import m015 from '../../../../../sql/migrations/015_grocery_lists.sql?raw';
import m016 from '../../../../../sql/migrations/016_api_tokens.sql?raw';
import m016Drop from '../../../../../sql/migrations/016-drop-user-ad-consent.sql?raw';
import m017 from '../../../../../sql/migrations/017_create_child_consent_records.sql?raw';
import m018 from '../../../../../sql/migrations/018_better_auth_tables.sql?raw';
import m019 from '../../../../../sql/migrations/019-drop-unused-group-tables.sql?raw';
import m020 from '../../../../../sql/migrations/020-drop-stale-ad-flag-columns.sql?raw';
import m021 from '../../../../../sql/migrations/021-taskfocus-focus-minutes-commands.sql?raw';
import m022 from '../../../../../sql/migrations/022-taskfocus-focus-started-at.sql?raw';
import m023 from '../../../../../sql/migrations/023-device-tokens.sql?raw';
import m024 from '../../../../../sql/migrations/024-task-categories.sql?raw';
import m025 from '../../../../../sql/migrations/025-taskfocus-sessions.sql?raw';
import m026 from '../../../../../sql/migrations/026-task-inactive.sql?raw';
import m027 from '../../../../../sql/migrations/027-reminder-deliveries.sql?raw';
import m028 from '../../../../../sql/migrations/028-lodestone-links.sql?raw';
import m029 from '../../../../../sql/migrations/029-task-lists.sql?raw';
import m030 from '../../../../../sql/migrations/030-entity-links.sql?raw';
import m031 from '../../../../../sql/migrations/031-ics-feeds-document-links.sql?raw';
import m032 from '../../../../../sql/migrations/032-task-list-prior-dates.sql?raw';
import m033 from '../../../../../sql/migrations/033-entity-links-follow-date.sql?raw';
import m034 from '../../../../../sql/migrations/034-lodestone-people-sync.sql?raw';
import m035 from '../../../../../sql/migrations/035-budget-connections.sql?raw';
import m037 from '../../../../../sql/migrations/037-task-list-rows.sql?raw';
import m036 from '../../../../../sql/migrations/036-nextcloud-connections.sql?raw';

export type BundledMigration = { name: string; sql: string };

const MIGRATIONS: BundledMigration[] = [
	{ name: '0000-baseline-tables.sql', sql: m0000 },
	{ name: '001_add_ads_columns.sql', sql: m001 },
	{ name: '002_add_family_members_role.sql', sql: m002 },
	{ name: '003_create_monetization_tables.sql', sql: m003 },
	{ name: '004_add_events_all_day.sql', sql: m004 },
	{ name: '005_add_event_recurrence.sql', sql: m005 },
	{ name: '006_anonymous_accounts.sql', sql: m006 },
	{ name: '007_create_tasks.sql', sql: m007 },
	{ name: '008_add_task_tags.sql', sql: m008 },
	{ name: '009_create_bug_reports.sql', sql: m009 },
	{ name: '010_add_matched_phrase_and_cascades.sql', sql: m010 },
	{ name: '011_add_subscription_member_limits.sql', sql: m011 },
	{ name: '012_add_task_actor_mirror_visibility.sql', sql: m012 },
	{ name: '013_add_receipt_tables_and_ingest.sql', sql: m013 },
	{ name: '014_add_events_calendar_index.sql', sql: m014 },
	{ name: '015_grocery_lists.sql', sql: m015 },
	{ name: '016_api_tokens.sql', sql: m016 },
	{ name: '016-drop-user-ad-consent.sql', sql: m016Drop },
	{ name: '017_create_child_consent_records.sql', sql: m017 },
	{ name: '018_better_auth_tables.sql', sql: m018 },
	{ name: '019-drop-unused-group-tables.sql', sql: m019 },
	{ name: '020-drop-stale-ad-flag-columns.sql', sql: m020 },
	{ name: '021-taskfocus-focus-minutes-commands.sql', sql: m021 },
	{ name: '022-taskfocus-focus-started-at.sql', sql: m022 },
	{ name: '023-device-tokens.sql', sql: m023 },
	{ name: '024-task-categories.sql', sql: m024 },
	{ name: '025-taskfocus-sessions.sql', sql: m025 },
	{ name: '026-task-inactive.sql', sql: m026 },
	{ name: '027-reminder-deliveries.sql', sql: m027 },
	{ name: '028-lodestone-links.sql', sql: m028 },
	{ name: '029-task-lists.sql', sql: m029 },
	{ name: '030-entity-links.sql', sql: m030 },
	{ name: '031-ics-feeds-document-links.sql', sql: m031 },
	{ name: '032-task-list-prior-dates.sql', sql: m032 },
	{ name: '033-entity-links-follow-date.sql', sql: m033 },
	{ name: '035-budget-connections.sql', sql: m035 },
	{ name: '034-lodestone-people-sync.sql', sql: m034 },
	{ name: '036-nextcloud-connections.sql', sql: m036 },
	{ name: '037-task-list-rows.sql', sql: m037 }
];

/** Sorted ascending by numeric prefix. */
export const bundledMigrations: BundledMigration[] = [...MIGRATIONS].sort((a, b) =>
	a.name.localeCompare(b.name, undefined, { numeric: true })
);
