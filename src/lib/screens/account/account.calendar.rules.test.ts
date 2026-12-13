/**
 * The Calendar section's data: the five views in the approved order, the zone
 * list (labels de-underscored, sorted, UTC when the browser has no
 * `Intl.supportedValuesOf`), and the consent trail's two sentences.
 *
 * Doc: ./README.md#invariants
 */
import { describe, expect, it } from 'vitest';
import {
	ACCOUNT_CALENDAR_VIEWS,
	ACCOUNT_NO_CONSENT_COPY,
	accountConsentDateFormat,
	accountConsentLabel,
	accountTimeZones
} from './account.calendar.rules';

describe('ACCOUNT_CALENDAR_VIEWS', () => {
	it('offers the five views in the approved order and wording', () => {
		expect(ACCOUNT_CALENDAR_VIEWS.map((view) => view.label)).toEqual([
			'Day View',
			'Week View',
			'Month View',
			'List View',
			'Dashboard (Day Dashboard)'
		]);
		expect(ACCOUNT_CALENDAR_VIEWS.map((view) => view.value)).toEqual([
			'dayView',
			'weekView',
			'monthView',
			'listView',
			'dashboard'
		]);
	});
});

describe('accountTimeZones', () => {
	it('falls back to UTC alone when the browser lacks supportedValuesOf', () => {
		const legacyIntl = {} as unknown as typeof Intl;
		expect(accountTimeZones(legacyIntl)).toEqual([{ value: 'UTC', label: 'UTC' }]);
	});

	it('shows underscores as spaces and sorts by the visible label', () => {
		const stub = {
			supportedValuesOf: () => ['Zulu/Zone', 'America/New_York', 'Alpha/Zone']
		} as unknown as typeof Intl;
		expect(accountTimeZones(stub)).toEqual([
			{ value: 'Alpha/Zone', label: 'Alpha/Zone' },
			{ value: 'America/New_York', label: 'America/New York' },
			{ value: 'UTC', label: 'UTC' },
			{ value: 'Zulu/Zone', label: 'Zulu/Zone' }
		]);
	});

	it('always offers UTC (Chromium omits it from supportedValuesOf, yet it is the default)', () => {
		const chromium = { supportedValuesOf: () => ['Europe/London'] } as unknown as typeof Intl;
		expect(accountTimeZones(chromium).map((zone) => zone.value)).toEqual(['Europe/London', 'UTC']);
	});

	it('does not duplicate UTC when the browser lists it', () => {
		const firefox = { supportedValuesOf: () => ['UTC', 'Europe/London'] } as unknown as typeof Intl;
		expect(accountTimeZones(firefox).map((zone) => zone.value)).toEqual(['Europe/London', 'UTC']);
	});

	it('adds the saved zone when the browser does not list it, so the select is never blank', () => {
		const chromium = { supportedValuesOf: () => ['Europe/London'] } as unknown as typeof Intl;
		expect(accountTimeZones(chromium, 'Etc/GMT+5').map((zone) => zone.value)).toEqual([
			'Etc/GMT+5',
			'Europe/London',
			'UTC'
		]);
		expect(accountTimeZones(chromium, null).map((zone) => zone.value)).toEqual([
			'Europe/London',
			'UTC'
		]);
	});
});

describe('accountConsentLabel', () => {
	const formatted = () => '12 March 2027';

	it('names each decision and dates it', () => {
		expect(accountConsentLabel('granted', '2027-03-12T10:00:00.000Z', formatted)).toBe(
			'Consented — 12 March 2027'
		);
		expect(accountConsentLabel('withdrawn', '2027-03-12T10:00:00.000Z', formatted)).toBe(
			'Consent withdrawn — 12 March 2027'
		);
	});

	it('reads an instant in en-GB long dates by default', () => {
		expect(accountConsentDateFormat(new Date('2027-03-12T12:00:00.000Z'))).toBe('12 March 2027');
	});

	it('keeps the approved empty-trail sentence', () => {
		expect(ACCOUNT_NO_CONSENT_COPY).toBe(
			'No ad consent recorded yet — the trail begins when the setting is first changed.'
		);
	});
});
