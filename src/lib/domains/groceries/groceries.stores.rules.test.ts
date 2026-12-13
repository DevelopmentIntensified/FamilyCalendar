/**
 * The store picker's rules: the family's previously used stores, ranked
 * (`rankGroceryStores`), the options a typed store field offers
 * (`groceryStoreOptions`: type-ahead over the known stores + "Add '<typed>'"
 * when nothing matches), and what picking one writes back into the comma list
 * (`groceryStoreInputWith`). Tables of input -> expected output, no setup.
 *
 * Doc: ./README.md#invariants
 */
import { describe, expect, it } from 'vitest';
import {
	groceryStoreInputWith,
	groceryStoreOptions,
	mergeGroceryStores,
	rankGroceryStores
} from './groceries.stores.rules';

describe('rankGroceryStores', () => {
	it.each([
		['nothing known', [], []],
		['one store', [{ store: 'Aldi', count: 1 }], ['Aldi']],
		[
			'most used first',
			[
				{ store: 'Aldi', count: 1 },
				{ store: 'Costco', count: 5 },
				{ store: 'Lidl', count: 3 }
			],
			['Costco', 'Lidl', 'Aldi']
		],
		[
			'two spellings of one shop sum into one, keeping the most used spelling',
			[
				{ store: 'aldi', count: 1 },
				{ store: ' Aldi ', count: 2 },
				{ store: 'Lidl', count: 2 }
			],
			['Aldi', 'Lidl']
		],
		[
			'ties break alphabetically, case-insensitively',
			[
				{ store: 'walmart', count: 1 },
				{ store: 'Costco', count: 1 },
				{ store: 'aldi', count: 1 }
			],
			['aldi', 'Costco', 'walmart']
		],
		[
			'blank and "Any store" are never shops',
			[
				{ store: '  ', count: 9 },
				{ store: 'Any store', count: 9 },
				{ store: 'Aldi', count: 1 }
			],
			['Aldi']
		]
	])('%s', (_label, entries, expected) => {
		expect(rankGroceryStores(entries)).toEqual(expected);
	});
});

describe('mergeGroceryStores', () => {
	it.each([
		['history only', ['Aldi', 'Lidl'], [], ['Aldi', 'Lidl']],
		['page only', [], ['Costco'], ['Costco']],
		['page stores not in history go after it', ['Aldi'], ['Costco', 'aldi'], ['Aldi', 'Costco']],
		['blank and Any store dropped', ['Aldi'], [' ', 'Any store'], ['Aldi']]
	])('%s', (_label, history, page, expected) => {
		expect(mergeGroceryStores(history, page)).toEqual(expected);
	});
});

const KNOWN = ['Costco', 'Aldi', 'Trader Joe’s', 'Walmart', 'Whole Foods'];

describe('groceryStoreOptions', () => {
	it.each([
		// [label, typed value, matches, add]
		['empty field lists every known store', '', KNOWN, null],
		['whitespace only is empty', '   ', KNOWN, null],
		['prefix match first, then anywhere', 'Al', ['Aldi', 'Walmart'], 'Al'],
		['case-insensitive', 'aLD', ['Aldi'], 'aLD'],
		['word-start match', 'foods', ['Whole Foods'], 'foods'],
		['prefix matches keep known order', 'w', ['Walmart', 'Whole Foods'], 'w'],
		['substring match after prefix matches', 'o', ['Costco', 'Trader Joe’s', 'Whole Foods'], 'o'],
		['no match offers Add', 'Kroger', [], 'Kroger'],
		['partial match still offers Add for the new name', 'Ald', ['Aldi'], 'Ald'],
		['exact match (any case) does not offer Add', 'aldi', ['Aldi'], null],
		['Add keeps the typed spelling, trimmed', '  Corner Shop ', [], 'Corner Shop'],
		['only the last comma segment is searched', 'Costco, Wa', ['Walmart'], 'Wa'],
		[
			'stores already chosen are not offered again',
			'Costco, ',
			['Aldi', 'Trader Joe’s', 'Walmart', 'Whole Foods'],
			null
		],
		['a chosen store is not offered as Add either', 'Kroger, kroger', [], null],
		['"Any store" is never offered as a new shop', 'Any store', [], null]
	])('%s', (_label, value, matches, add) => {
		const options = groceryStoreOptions(KNOWN, value);
		expect(options.matches).toEqual(matches);
		expect(options.add).toBe(add);
	});

	it('ranks prefix, then word-start, then anywhere', () => {
		const known = ['Taffy Town', 'Bakery Fresh', 'Farm Shop'];
		expect(groceryStoreOptions(known, 'f').matches).toEqual([
			'Farm Shop',
			'Bakery Fresh',
			'Taffy Town'
		]);
	});

	it('caps the list', () => {
		const many = Array.from({ length: 20 }, (_, i) => `Shop ${i}`);
		expect(groceryStoreOptions(many, '').matches).toHaveLength(8);
		expect(groceryStoreOptions(many, 'shop', 3).matches).toEqual(['Shop 0', 'Shop 1', 'Shop 2']);
	});
});

describe('groceryStoreInputWith', () => {
	it.each([
		['empty field', '', 'Aldi', 'Aldi'],
		['replaces the typed fragment', 'Al', 'Aldi', 'Aldi'],
		['keeps earlier picks', 'Costco, Al', 'Aldi', 'Costco, Aldi'],
		['after a trailing comma', 'Costco,', 'Aldi', 'Costco, Aldi'],
		['normalizes spacing of earlier picks', ' Costco ,  Wal', 'Walmart', 'Costco, Walmart'],
		['drops empty segments', 'Costco,, Al', 'Aldi', 'Costco, Aldi']
	])('%s', (_label, value, store, expected) => {
		expect(groceryStoreInputWith(value, store)).toBe(expected);
	});
});
