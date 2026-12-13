/**
 * The store picker as the person sees it: a combobox that lists the family's
 * previously used stores while typing (only the comma segment being typed),
 * offers "Add “<typed>”" when the shop is new, and picks with a tap or the
 * keyboard without submitting the surrounding form.
 *
 * Doc: ../README.md#invariants
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { groceryStoreOptions } from '../groceries.stores.rules';
import GroceryStorePicker from './GroceryStorePicker.svelte';

afterEach(cleanup);

const KNOWN = ['Costco', 'Aldi', 'Walmart'];

function setup(initial = '') {
	const picks: string[] = [];
	const inputs: string[] = [];
	let value = initial;
	const view = render(GroceryStorePicker, {
		props: {
			value,
			options: groceryStoreOptions(KNOWN, value),
			label: 'Stores for this item',
			oninput: (next: string) => {
				inputs.push(next);
				value = next;
			},
			onpick: (store: string) => picks.push(store)
		}
	});
	const rerender = async () => {
		await view.rerender({ value, options: groceryStoreOptions(KNOWN, value) });
	};
	return {
		picks,
		inputs,
		rerender,
		input: screen.getByRole('combobox', { name: 'Stores for this item' })
	};
}

describe('GroceryStorePicker', () => {
	it('is a collapsed combobox until focused', async () => {
		const { input } = setup();
		expect(input).toHaveAttribute('aria-expanded', 'false');
		expect(screen.queryByRole('listbox')).toBeNull();

		await fireEvent.focus(input);

		expect(input).toHaveAttribute('aria-expanded', 'true');
		const names = screen.getAllByRole('option').map((option) => option.textContent?.trim());
		expect(names).toEqual(['Costco', 'Aldi', 'Walmart']);
	});

	it('narrows as you type and offers Add for a new shop', async () => {
		const { input, inputs, rerender } = setup();
		await fireEvent.focus(input);
		await fireEvent.input(input, { target: { value: 'Krog' } });
		expect(inputs).toEqual(['Krog']);
		await rerender();

		const options = screen.getAllByRole('option');
		expect(options.map((option) => option.textContent?.trim())).toEqual(['Add “Krog”']);
	});

	it('picks a store on tap and closes', async () => {
		const { input, picks } = setup('Co');
		await fireEvent.focus(input);
		await fireEvent.mouseDown(screen.getByRole('option', { name: 'Costco' }));

		expect(picks).toEqual(['Costco']);
		expect(screen.queryByRole('listbox')).toBeNull();
	});

	it('picks the new name from the Add option', async () => {
		const { input, picks } = setup('Corner Shop');
		await fireEvent.focus(input);
		await fireEvent.mouseDown(screen.getByRole('option', { name: 'Add “Corner Shop”' }));
		expect(picks).toEqual(['Corner Shop']);
	});

	it('moves with the arrow keys and picks with Enter, without submitting the form', async () => {
		const { input, picks } = setup();
		await fireEvent.focus(input);
		await fireEvent.keyDown(input, { key: 'ArrowDown' });
		await fireEvent.keyDown(input, { key: 'ArrowDown' });
		expect(screen.getByRole('option', { name: 'Aldi' })).toHaveAttribute('aria-selected', 'true');
		expect(input.getAttribute('aria-activedescendant')).toBe(
			screen.getByRole('option', { name: 'Aldi' }).id
		);

		const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
		input.dispatchEvent(enter);
		expect(enter.defaultPrevented).toBe(true);
		expect(picks).toEqual(['Aldi']);
	});

	it('leaves Enter alone (form submits) when no option is active', async () => {
		const { input, picks } = setup();
		await fireEvent.focus(input);
		const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
		input.dispatchEvent(enter);
		expect(enter.defaultPrevented).toBe(false);
		expect(picks).toEqual([]);
	});

	it('closes on Escape', async () => {
		const { input } = setup();
		await fireEvent.focus(input);
		await fireEvent.keyDown(input, { key: 'Escape' });
		expect(screen.queryByRole('listbox')).toBeNull();
	});

	it('shows nothing when there is nothing to offer', async () => {
		const picks: string[] = [];
		render(GroceryStorePicker, {
			props: {
				value: '',
				options: groceryStoreOptions([], ''),
				label: 'Stores',
				oninput: () => {},
				onpick: (store: string) => picks.push(store)
			}
		});
		const input = screen.getByRole('combobox', { name: 'Stores' });
		await fireEvent.focus(input);
		expect(screen.queryByRole('listbox')).toBeNull();
		expect(input).toHaveAttribute('aria-expanded', 'false');
	});
});
