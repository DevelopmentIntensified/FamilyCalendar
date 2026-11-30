/**
 * Account sections speak to families, not developers: no schema names, loader
 * talk or design rationale in rendered copy (QA 2026-11-30).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/svelte';
import AccountDashboardSection from './AccountDashboardSection.svelte';
import AccountFamiliesSection from './AccountFamiliesSection.svelte';

afterEach(cleanup);

const enhance = () => ({ destroy() {} });

describe('AccountDashboardSection copy', () => {
	it('labels an unbuilt card "Coming soon" with no loader/mount talk', () => {
		render(AccountDashboardSection, {
			props: {
				enhance,
				model: {
					section: 'dashboard',
					hidden: [],
					modules: [
						{
							id: 'glance',
							label: 'At a glance',
							scope: 'personal',
							band: 'info',
							meaning: 'Show today’s events and counts.',
							mounted: true
						},
						{
							id: 'meals',
							label: 'Meals',
							scope: 'family',
							band: 'card',
							meaning: 'Show the family meal plan.',
							mounted: false
						}
					]
				}
			}
		});
		const page = document.body.textContent ?? '';
		expect(page).toContain('Coming soon');
		for (const devNote of ['loader', 'not mounted', 'parked', 'writes a value']) {
			expect(page).not.toContain(devNote);
		}
	});
});

describe('AccountFamiliesSection copy', () => {
	it('points to the family page, without design rationale', () => {
		render(AccountFamiliesSection, {
			props: {
				families: [
					{ id: 'f1', name: 'Home', role: 'creator', memberType: 'parent', memberCount: 3 }
				]
			}
		});
		const page = (document.body.textContent ?? '').replace(/\s+/g, ' ');
		expect(page).toContain('You belong to 1 family.');
		expect(page).toContain('Open a family to manage its members and settings.');
		expect(page).not.toContain('irreversible');
	});
});
