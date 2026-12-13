/**
 * A family named "Family" (or with an empty name, which falls back to
 * "Family") shares its crumb label with the "Family" crumb — keyed by label,
 * the detail page crashed with each_key_duplicate.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/svelte';
import FamilyHubBreadcrumbs from './FamilyHubBreadcrumbs.svelte';
import type { FamilyHubModel } from '../familyHub.contract';

afterEach(cleanup);

const family = (name: string) => ({ id: 'f1', name }) as unknown as FamilyHubModel['family'];

describe('FamilyHubBreadcrumbs', () => {
	it('renders a family named like a crumb', () => {
		render(FamilyHubBreadcrumbs, { props: { family: family('Family') } });
		expect(screen.getAllByText('Family')).toHaveLength(2);
	});

	it('renders a family with no name', () => {
		render(FamilyHubBreadcrumbs, { props: { family: family('') } });
		expect(screen.getAllByText('Family')).toHaveLength(2);
	});
});
