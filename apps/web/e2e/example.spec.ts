import { expect, test } from '@playwright/test';

test('has title', async ({ page }) => {
    await page.goto('/');

    // Expect a title "to contain" a substring.
    await expect(page).toHaveTitle(/Agent Commons/);
});

test('renders marketplace link', async ({ page }) => {
    await page.goto('/');

    // Check if we can navigate to marketplace or at least see the link
    // Adjust selector based on actual UI
    // For now, just checking if the page loads content
    await expect(page.getByRole('main')).toBeVisible();
});
