
import { expect, test } from '@playwright/test';

test('should run a helper successfully', async ({ page }) => {
    // Set bypass header for middleware
    await page.setExtraHTTPHeaders({ 'x-e2e-bypass': 'true' });

    // 1. Navigate to Marketplace (Home)
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('The App Store', { timeout: 30000 });

    // 2. Select a Helper (invoice-helper)
    // The API returns "invoice-helper" (lowercase).
    const helperCard = page.getByText('invoice-helper').first();
    if (await helperCard.isVisible()) {
        // Find the "View Details" button within the card or nearby
        await page.getByRole('link', { name: 'View Details' }).first().click();
    } else {
        // Fallback
        await page.getByRole('link', { name: 'View Details' }).first().click();
    }

    // Verify we are on the details page
    await expect(page).toHaveURL(/\/marketplace\/.+/);

    // Wait for loading skeleton to disappear
    await expect(page.locator('.animate-pulse')).not.toBeVisible({ timeout: 15000 });

    // 3. Verify Details Page
    await expect(page.getByText('Back to Marketplace')).toBeVisible();
    await expect(page.getByText('Test in Console')).toBeVisible({ timeout: 10000 });
    await page.getByText('Test in Console').click();

    // 4. Verify Console Runner Page
    await expect(page).toHaveURL(/\/console\/helpers\/.+/);
    await expect(page.getByRole('button', { name: 'Run Helper' })).toBeVisible();

    // 5. Start Run
    await page.getByRole('button', { name: 'Run Helper' }).click();

    // 5. Fill Inputs (if any)
    // For Invoice Helper, inputs might be optional or have defaults.
    // We'll wait for the form to be visible.
    await expect(page.getByText('Configure Run')).toBeVisible();

    // Submit the run
    await page.getByRole('button', { name: 'Run Helper' }).click();

    // 6. Verify Navigation to Console
    await expect(page).toHaveURL(/\/console\/runs\/.+/);

    // 7. Wait for Completion
    // The status should eventually become "succeeded".
    // We increase timeout because Temporal might take a few seconds.
    await expect(page.getByText('succeeded')).toBeVisible({ timeout: 30000 });

    // 8. Verify Receipt
    await expect(page.getByText('Receipt Generated')).toBeVisible();
});
