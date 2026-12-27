import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { backupData, backupZip } from './helpers';

/** The automated part of WCAG 2.2 AA: it can't judge everything, but what it finds is wrong. */
async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((node) => node.html).join('\n')}`)).toEqual([]);
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`every screen passes the accessibility rules in ${colorScheme} mode`, async ({ page }) => {
    // Without the transitions, colours are measured as they end up.
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await page.goto('/');
    await expectAccessible(page);

    await page.getByTestId('file-input').setInputFiles({
      name: 'my-backup.zip',
      mimeType: 'application/zip',
      buffer: backupZip(backupData()),
    });
    await expect(page.getByTestId('backup-editor')).toBeVisible();
    await expectAccessible(page);

    await page.getByRole('button', { name: /Unused Lot/ }).click();
    const dialog = page.getByTestId('bean-dialog');
    await dialog.getByLabel('Name').fill('');
    await dialog.getByRole('button', { name: 'Add origin' }).click();
    await dialog.getByLabel('Unfreeze date').fill('2026-09-01');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog.getByText('Required')).toBeVisible();
    await expectAccessible(page);

    await page.keyboard.press('Escape');
    await expect(page.getByTestId('confirm-discard')).toBeVisible();
    await expectAccessible(page);
    await page.getByRole('button', { name: 'Discard changes' }).click();

    for (const { tab, record, dialog: opened } of [
      { tab: /^Brews/, record: /Finca Example/, dialog: 'brew-dialog' },
      { tab: /^Grinders/, record: /Grinder/, dialog: 'gear-dialog' },
      { tab: /^Methods/, record: /V60/, dialog: 'gear-dialog' },
    ]) {
      await page.getByRole('tab', { name: tab }).click();
      const list = page.getByRole('tabpanel');
      await expectAccessible(page);
      // Brews show as a table on wide screens, where the button is the date in the row.
      const row = list.getByRole('row').filter({ hasText: record });
      const card = list.getByRole('button', { name: record });
      await row.getByRole('button').or(card).first().click();
      await expect(page.getByTestId(opened)).toBeVisible();
      await expectAccessible(page);
      await page.keyboard.press('Escape');
      await expect(page.getByTestId(opened)).toBeHidden();
    }

    await page.getByRole('button', { name: 'Add bean from URL' }).click();
    await expect(page.getByTestId('add-from-link')).toBeVisible();
    await expectAccessible(page);
  });
}
