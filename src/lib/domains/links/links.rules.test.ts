import { describe, expect, it } from 'vitest';
import {
	canonicalPair,
	isLinkKind,
	otherEnd,
	pairRefusal,
	refKey,
	taskEnd,
	type LinkRef
} from './links.rules';

const task: LinkRef = { kind: 'task', id: 't1' };
const event: LinkRef = { kind: 'event', id: 'e1' };
const bill: LinkRef = { kind: 'bill', id: 'b1' };

describe('canonicalPair', () => {
	it('stores (A,B) and (B,A) as the same pair', () => {
		expect(canonicalPair(task, event)).toEqual(canonicalPair(event, task));
	});
	it('orders by kind, then id', () => {
		expect(canonicalPair(task, bill).a).toEqual(bill);
		expect(canonicalPair({ kind: 'task', id: 'b' }, { kind: 'task', id: 'a' }).a.id).toBe('a');
	});
});

describe('pairRefusal', () => {
	it('allows a Task with each other kind', () => {
		expect(pairRefusal(task, event)).toBeNull();
		expect(pairRefusal(bill, task)).toBeNull();
		expect(pairRefusal(task, { kind: 'grocery_item', id: 'g1' })).toBeNull();
	});
	it('refuses a self link, two Tasks and pairs with no Task', () => {
		expect(pairRefusal(task, task)).toBe('same_entity');
		expect(pairRefusal(task, { kind: 'task', id: 't2' })).toBe('two_tasks');
		expect(pairRefusal(event, bill)).toBe('needs_task');
	});
});

describe('otherEnd / taskEnd / isLinkKind', () => {
	it('returns the end that is not self', () => {
		const pair = canonicalPair(task, event);
		expect(otherEnd(pair, task)).toEqual(event);
		expect(otherEnd(pair, event)).toEqual(task);
		expect(taskEnd(pair)).toEqual(task);
		expect(refKey(event)).toBe('event:e1');
	});
	it('knows the closed kind set', () => {
		expect(isLinkKind('bill')).toBe(true);
		expect(isLinkKind('contact')).toBe(false);
	});
});
