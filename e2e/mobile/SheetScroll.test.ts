import type { CDPSession, Page } from '@playwright/test';
import { test, expect, loginWithSession } from '../testUtils';

/**
 * Owner, Android Chrome (~412px): "I can't scroll down to see the time or any
 * of the other extra details" in Create New Event. The event form was a second
 * `overflow-y-auto overscroll-contain` box inside the Sheet's scrolling body;
 * unbounded, it never scrolled, and `contain` swallowed the touch swipe the
 * body needed. A wheel still worked, so desktop never showed it.
 *
 * Playwright's touchscreen only taps, so the swipe is real CDP touch events
 * (`Input.synthesizeScrollGesture` does not scroll in headless shell).
 */
async function swipeUp(page: Page, cdp: CDPSession, x: number, from: number, distance: number) {
	const steps = 12;
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: from }] });
	for (let step = 1; step <= steps; step++) {
		await cdp.send('Input.dispatchTouchEvent', {
			type: 'touchMove',
			touchPoints: [{ x, y: from - (distance * step) / steps }]
		});
		await page.waitForTimeout(16);
	}
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
	await page.waitForTimeout(300);
}

test('create sheet: a touch swipe scrolls the form to its last fields', async ({
	page,
	testUser
}) => {
	await page.setViewportSize({ width: 412, height: 839 });
	await loginWithSession(page, testUser.email);
	await page.goto('/calendar');
	await page.waitForLoadState('networkidle');
	await page.getByRole('button', { name: 'Month' }).click();

	await page.locator('[data-testid="month-day-cell"]').nth(10).click();
	await page.getByRole('dialog', { name: 'Day actions' }).getByText('Add event').click();

	const sheet = page.getByRole('dialog', { name: 'Create New Event' });
	await expect(sheet).toBeVisible();
	const form = sheet.getByTestId('event-form');
	await expect(form).toBeVisible();

	// One scroller: the form is not a scroll box of its own, the body above it
	// is, and the panel fits the screen.
	const layout = await form.evaluate((node) => {
		const body = node.parentElement as HTMLElement;
		const panel = body.closest('[role="dialog"]') as HTMLElement;
		return {
			formOverflow: getComputedStyle(node).overflowY,
			bodyOverflow: getComputedStyle(body).overflowY,
			bodyScrollable: body.scrollHeight > body.clientHeight,
			panelBottom: panel.getBoundingClientRect().bottom
		};
	});
	expect(layout.formOverflow).toBe('visible');
	expect(layout.bodyOverflow).toBe('auto');
	expect(layout.bodyScrollable).toBe(true);
	expect(layout.panelBottom).toBeLessThanOrEqual(839);

	const box = await sheet.boundingBox();
	if (!box) throw new Error('create sheet not visible');
	const cdp = await page.context().newCDPSession(page);
	for (let swipe = 0; swipe < 3; swipe++) {
		await swipeUp(page, cdp, box.x + box.width / 2, box.y + box.height * 0.75, 350);
	}

	const scrollTop = await form.evaluate((node) => (node.parentElement as HTMLElement).scrollTop);
	expect(scrollTop).toBeGreaterThan(0);
	await expect(sheet.getByLabel(/Start Time/)).toBeInViewport();
	await expect(sheet.getByPlaceholder(/Where\?/)).toBeInViewport();

	// The pinned footer sits below the last field, never on top of it.
	const location = await sheet.getByPlaceholder(/Where\?/).boundingBox();
	const cancel = await sheet.getByRole('button', { name: 'Cancel' }).boundingBox();
	if (!location || !cancel) throw new Error('location or footer missing');
	expect(location.y + location.height).toBeLessThanOrEqual(cancel.y);
});
