import { expect, test } from '@playwright/test';
import { emptyState, installFakeApi } from './support/fake-api.mjs';
import { createShow, gotoTab, signUpAndOnboard } from './support/app';

/**
 * The phone's own Back: the Android button or gesture, the edge swipe.
 *
 * The app has no routes, so Back used to have nothing of the app's to go back
 * through and left it. `page.goBack()` is that button.
 */
test.describe('the system Back', () => {
  test('goes up one screen at a time and never out of the app', async ({ page, context }) => {
    await installFakeApi(context, emptyState());
    await signUpAndOnboard(page);
    const heading = (name: string) => page.getByRole('heading', { name, level: 1, exact: true });

    // A show, back to the list.
    await createShow(page, 'Friday Late');
    await expect(page.locator('.show-detail')).toBeVisible();
    await page.goBack();
    await expect(heading('Shows')).toBeVisible();

    // A page behind More, back to More, back to the list.
    await gotoTab(page, 'More');
    await page.locator('.more-item').filter({ hasText: 'Expenses' }).click();
    await expect(heading('Expenses')).toBeVisible();
    await page.goBack();
    await expect(heading('More')).toBeVisible();
    await page.goBack();
    await expect(heading('Shows')).toBeVisible();

    // Moving between tabs is not a trail to walk back through: one Back from
    // the third tab visited is the list.
    await gotoTab(page, 'Rolodex');
    await gotoTab(page, 'Music');
    await gotoTab(page, 'Settings');
    await page.goBack();
    await expect(heading('Shows')).toBeVisible();
    await expect(page.locator('.app-main')).toBeVisible();
  });

  test('closes the dialog on top and leaves the screen under it', async ({ page, context }) => {
    await installFakeApi(context, emptyState());
    await signUpAndOnboard(page);

    await page.getByRole('button', { name: '+ New Show' }).first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await page.goBack();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Shows', level: 1 })).toBeVisible();

    // Closed by its own button, the dialog leaves no entry behind: the next
    // Back is for the screen, not a dialog that is already gone.
    await gotoTab(page, 'More');
    await page.locator('.more-item').filter({ hasText: 'Expenses' }).click();
    await page.goBack();
    await expect(page.getByRole('heading', { name: 'More', level: 1 })).toBeVisible();
  });

  test('drops the trail of screens a reload closed', async ({ page, context }) => {
    await installFakeApi(context, emptyState());
    await signUpAndOnboard(page);
    await gotoTab(page, 'More');
    await page.locator('.more-item').filter({ hasText: 'Expenses' }).click();
    await expect(page.getByRole('heading', { name: 'Expenses', level: 1 })).toBeVisible();

    // The reload keeps the session's history but not the screens it was for.
    await page.reload();
    await expect(page.locator('.app-main, .landing')).toBeVisible();
    await expect.poll(() => page.evaluate(() => (history.state as { appBackDepth?: number } | null)?.appBackDepth ?? 0)).toBe(0);
  });
});

test('a tab has no back link above its title on a phone', async ({ page, context }, testInfo) => {
  await installFakeApi(context, emptyState());
  await signUpAndOnboard(page);
  const phone = testInfo.project.name === 'phone';
  for (const tab of ['Rolodex', 'Music', 'More', 'Settings']) {
    await gotoTab(page, tab);
    const back = page.locator('.page-header__back');
    if (phone) await expect(back).toBeHidden();
    else await expect(back).toBeVisible();
  }
  // A page behind More is not a tab, and keeps its way back.
  await gotoTab(page, 'More');
  await page.locator('.more-item').filter({ hasText: 'Expenses' }).click();
  await expect(page.locator('.page-header__back')).toBeVisible();
});
