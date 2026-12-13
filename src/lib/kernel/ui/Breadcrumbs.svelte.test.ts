/**
 * The breadcrumb trail. Crumb labels are not unique (a family named "Family"
 * under the "Family" crumb crashed /family/invitations with each_key_duplicate).
 */
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/svelte';
import Breadcrumbs from './Breadcrumbs.svelte';

afterEach(cleanup);

describe('Breadcrumbs', () => {
	it('links every crumb but the last', () => {
		render(Breadcrumbs, {
			props: { crumbs: [{ label: 'Calendar', href: '/calendar' }, { label: 'Invitations' }] }
		});
		expect(screen.getByRole('link', { name: 'Calendar' })).toHaveAttribute('href', '/calendar');
		expect(screen.queryByRole('link', { name: 'Invitations' })).toBeNull();
	});

	it('renders crumbs that share a label', () => {
		render(Breadcrumbs, {
			props: {
				crumbs: [
					{ label: 'Family', href: '/family' },
					{ label: 'Family', href: '/family/1' },
					{ label: 'Invitations' }
				]
			}
		});
		expect(screen.getAllByText('Family')).toHaveLength(2);
	});
});
