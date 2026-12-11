import { test, expect } from '@playwright/test';

// #334: a guest (Anonymous Account) who already has a real account reaches
// the login form without logging out. Visiting /calendar with no cookie
// creates the guest session (hooks.server.ts), so no fixture user is needed.
test.describe('Guest can log in without logging out (#334)', () => {
	test('guest banner Log in link opens the login form for a guest', async ({ page }) => {
		await page.goto('/calendar');
		await page.getByRole('link', { name: /already have an account\? log in/i }).click();

		await expect(page).toHaveURL(/\/login$/);
		await expect(page.getByText('You are already logged in.')).toHaveCount(0);
		await expect(page.getByText(/merge the guest calendar/i)).toBeVisible();
		await expect(page.getByRole('link', { name: /back to my guest calendar/i })).toBeVisible();
	});

	test('profile menu offers Log in to a guest on desktop', async ({ page }) => {
		await page.setViewportSize({ width: 1280, height: 800 });
		await page.goto('/calendar');
		await page.locator('[data-testid="profile-dropdown-container"] button').click();
		await page.getByRole('link', { name: 'Log in to my account' }).click();

		await expect(page).toHaveURL(/\/login$/);
		await expect(page.locator('input[type="password"]')).toBeVisible();
	});
});
