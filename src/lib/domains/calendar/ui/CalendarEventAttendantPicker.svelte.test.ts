/**
 * The attendee chips name people, never ids: a member's remove button reads
 * their display name, and a free-text guest's reads the name typed.
 *
 * Doc: ../../README.md#public-interface
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import CalendarEventAttendantPicker from './CalendarEventAttendantPicker.svelte';

afterEach(cleanup);

function renderPicker(selected: string[]) {
	const ontoggle = vi.fn();
	render(CalendarEventAttendantPicker, {
		props: {
			selected,
			members: [{ userId: 'usr_9f2c1', firstName: 'Mia', lastName: 'Rivera' }],
			recent: [],
			inviteTypes: {},
			ontoggle,
			ontype: vi.fn()
		}
	});
	return { ontoggle };
}

describe('CalendarEventAttendantPicker remove buttons', () => {
	it('names a member by display name, not by user id', async () => {
		const { ontoggle } = renderPicker(['usr_9f2c1']);
		expect(screen.queryByRole('button', { name: /usr_9f2c1/ })).toBeNull();
		await fireEvent.click(screen.getByRole('button', { name: 'Remove Mia Rivera' }));
		expect(ontoggle).toHaveBeenCalledWith('usr_9f2c1');
	});

	it('names a guest by the name typed', () => {
		renderPicker(['Grandma Jo']);
		expect(screen.getByRole('button', { name: 'Remove Grandma Jo' })).toBeTruthy();
	});
});
