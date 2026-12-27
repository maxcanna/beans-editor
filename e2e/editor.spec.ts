import { expect, test, type Locator, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import {
  backupData,
  backupZip,
  readBackupJson,
  sharePost,
  storedDraft,
  waitForServiceWorker,
} from './helpers';

async function openBackup(page: Page, data?: object, otherFiles?: Record<string, string>) {
  await page.getByTestId('file-input').setInputFiles({
    name: 'my-backup.zip',
    mimeType: 'application/zip',
    buffer: backupZip(data, otherFiles),
  });
  await expect(page.getByTestId('backup-editor')).toBeVisible();
}

async function downloadBytes(page: Page) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download backup' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('my-backup.zip');
  const path = await download.path();
  const { readFileSync } = await import('node:fs');
  return readFileSync(path);
}

const downloadBackup = async (page: Page) => readBackupJson(await downloadBytes(page));

async function renameUnusedLot(page: Page, name: string) {
  await page.getByRole('button', { name: /Unused Lot/ }).click();
  const dialog = page.getByTestId('bean-dialog');
  await dialog.getByLabel('Name').fill(name);
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();
  // Stored too, so a reload or a share brings it back.
  await expect
    .poll(async () => (await storedDraft(page))?.data.BEANS.map((bean) => bean.name))
    .toContain(name);
}

test.beforeEach(async ({ page }) => {
  // Playwright can't drive the native save picker; these tests exercise the anchor download.
  await page.addInitScript(() => delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker);
  await page.goto('/');
});

test('edits a bean and downloads a backup that keeps everything else', async ({ page }) => {
  await openBackup(page);
  await page.getByRole('button', { name: /Finca Example/ }).click();
  const dialog = page.getByTestId('bean-dialog');
  await dialog.getByLabel('Roaster').fill('New Roasters');
  await dialog.getByLabel('Degree of roast').selectOption('FULL_CITY_ROAST');
  await dialog.getByLabel('Roast level (0 to 5)').fill('3.5');
  await dialog.getByRole('button', { name: 'Add origin' }).click();
  await dialog.getByLabel('Country').fill('Kenya');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('save-state')).toHaveText('Unsaved changes');

  const json = await downloadBackup(page);
  await expect(page.getByTestId('save-state')).toBeHidden();
  const expected = backupData();
  expect(json).toEqual({
    ...expected,
    BEANS: [
      {
        ...expected.BEANS[0],
        roaster: 'New Roasters',
        roast: 'FULL_CITY_ROAST',
        roast_range: 3.5,
        bean_information: [
          {
            purchasing_price: 0,
            fob_price: 0,
            country: 'Kenya',
            region: '',
            farm: '',
            farmer: '',
            elevation: '',
            variety: '',
            processing: '',
            harvest_time: '',
            certification: '',
            percentage: 0,
          },
        ],
      },
      expected.BEANS[1],
    ],
  });
});

test('warns about contradicting dates without blocking the save', async ({ page }) => {
  await openBackup(page);
  await page.getByRole('button', { name: /Unused Lot/ }).click();
  const dialog = page.getByTestId('bean-dialog');
  const unfreeze = dialog.getByLabel('Unfreeze date');
  await unfreeze.fill('2026-09-01');
  await expect(unfreeze).toHaveAccessibleDescription('There is no freeze date');
  await dialog.getByLabel('Freeze date', { exact: true }).fill('2026-09-02');
  await expect(unfreeze).toHaveAccessibleDescription('Earlier than the freeze date');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();
});

test('adds a bean with the fields the app expects', async ({ page }) => {
  await openBackup(page);
  await page.getByRole('button', { name: 'Add bean', exact: true }).click();
  const dialog = page.getByTestId('bean-dialog');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog.getByText('Required')).toBeVisible();
  await expect(dialog.getByLabel('Name')).toBeFocused();

  await dialog.getByLabel('Name').fill('Brand New');
  await dialog.getByLabel('Roast date').fill('2025-04-30');
  await dialog.getByLabel('Weight (g)').fill('1000');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('tab', { name: 'Beans 3' })).toBeVisible();

  const beans = (await downloadBackup(page))['BEANS'] as Record<string, unknown>[];
  const added = beans.at(-1)!;
  expect(added).toMatchObject({ name: 'Brand New', weight: 1000, beanMix: 'SINGLE_ORIGIN', finished: false });
  expect(added['config']).toMatchObject({ uuid: expect.stringMatching(/^[0-9a-f-]{36}$/) });
  expect(new Date(added['roastingDate'] as string).getDate()).toBe(30);
});

test('edits the buy date and best before date of a bean', async ({ page }) => {
  await openBackup(page);
  await page.getByRole('button', { name: /Finca Example/ }).click();
  const dialog = page.getByTestId('bean-dialog');
  await expect(dialog.getByLabel('Buy date')).toHaveValue('');
  await expect(dialog.getByLabel('Best before')).toHaveValue('');
  await dialog.getByLabel('Buy date').fill('2026-09-18');
  await dialog.getByLabel('Best before').fill('2027-03-15');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();

  const beans = (await downloadBackup(page))['BEANS'] as Record<string, unknown>[];
  const bean = beans.find((b) => b['name'] === 'Finca Example')!;
  const iso = (day: string) => page.evaluate((d) => new Date(`${d}T00:00:00`).toISOString(), day);
  expect(bean).toMatchObject({ buyDate: await iso('2026-09-18'), bestDate: await iso('2027-03-15') });
  expect(bean['futureField']).toBe('kept');

  await page.getByRole('button', { name: /Finca Example/ }).click();
  await expect(dialog.getByLabel('Buy date')).toHaveValue('2026-09-18');
  await expect(dialog.getByLabel('Best before')).toHaveValue('2027-03-15');
});

test('filters beans by buy date', async ({ page }) => {
  const data = backupData();
  data.BEANS[0]!['buyDate'] = '2026-03-10T12:00:00.000Z';
  data.BEANS[1]!['buyDate'] = '2026-04-10T12:00:00.000Z';
  await openBackup(page, data);
  const finca = page.getByRole('button', { name: /Finca Example/ });
  const unused = page.getByRole('button', { name: /Unused Lot/ });
  // On a phone the filters fold behind a button.
  const toggle = page.getByRole('button', { name: 'Filters', exact: true });
  if (await toggle.isVisible()) await toggle.click();

  await page.getByLabel('Buy date from').fill('2026-04-01');
  await expect(unused).toBeVisible();
  await expect(finca).toBeHidden();
  await expect(page.getByTestId('beans-count')).toHaveText(/^Showing 1 of \d+$/);
  await page.getByLabel('Buy date to').fill('2026-04-05');
  await expect(unused).toBeHidden();
  await page.getByLabel('Buy date from').fill('2026-03-10');
  await page.getByLabel('Buy date to').fill('2026-03-10');
  await expect(finca).toBeVisible();
  await expect(unused).toBeHidden();

  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(finca).toBeVisible();
  await expect(unused).toBeVisible();
});

test('filters beans by roast date', async ({ page }) => {
  const data = backupData();
  data.BEANS[0]!['roastingDate'] = '2026-03-10T12:00:00.000Z';
  data.BEANS[1]!['roastingDate'] = '2026-04-10T12:00:00.000Z';
  await openBackup(page, data);
  const finca = page.getByRole('button', { name: /Finca Example/ });
  const unused = page.getByRole('button', { name: /Unused Lot/ });
  const toggle = page.getByRole('button', { name: 'Filters', exact: true });
  if (await toggle.isVisible()) await toggle.click();

  await page.getByLabel('Roast date from').fill('2026-04-01');
  await expect(unused).toBeVisible();
  await expect(finca).toBeHidden();
  await page.getByLabel('Roast date from').fill('2026-03-01');
  await page.getByLabel('Roast date to').fill('2026-03-31');
  await expect(finca).toBeVisible();
  await expect(unused).toBeHidden();

  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(finca).toBeVisible();
  await expect(unused).toBeVisible();
});

test('sorts the bean table by clicking a column header', async ({ page }) => {
  await openBackup(page);
  await page.getByRole('button', { name: 'Grid' }).click();
  const table = page.getByTestId('bean-grid');
  const names = () => table.locator('tbody th button').allInnerTexts();
  // Newest first, until a header is clicked.
  expect(await names()).toEqual(['Finca Example', 'Unused Lot']);

  const roaster = table.getByRole('columnheader', { name: 'Roaster', exact: true });
  await expect(roaster).toHaveAttribute('aria-sort', 'none');
  await roaster.getByRole('button').click();
  await expect(roaster).toHaveAttribute('aria-sort', 'ascending');
  expect(await names()).toEqual(['Unused Lot', 'Finca Example']);
  await roaster.getByRole('button').click();
  await expect(roaster).toHaveAttribute('aria-sort', 'descending');
  expect(await names()).toEqual(['Finca Example', 'Unused Lot']);

  // A third click goes back to the default order; another column starts over.
  await roaster.getByRole('button').click();
  await expect(roaster).toHaveAttribute('aria-sort', 'none');
  await table.getByRole('columnheader', { name: 'Name', exact: true }).getByRole('button').click();
  await expect(roaster).toHaveAttribute('aria-sort', 'none');
  expect(await names()).toEqual(['Finca Example', 'Unused Lot']);
});

test('shows brews as cards or as a table that sorts by column', async ({ page }) => {
  const data = backupData();
  data.BREWS.push({
    bean: 'bean-unused',
    mill: 'mill-1',
    method_of_preparation: 'prep-1',
    grind_weight: 18,
    config: { uuid: 'brew-2', unix_timestamp: 1_700_100_000 },
  });
  await openBackup(page, data);
  await page.getByRole('tab', { name: 'Brews 2' }).click();
  await page.getByRole('button', { name: 'Cards' }).click();
  await expect(page.getByTestId('brew-cards')).toBeVisible();

  await page.getByRole('button', { name: 'Grid' }).click();
  const table = page.getByTestId('brew-table');
  await expect(table).toBeVisible();
  const beanColumn = () => table.locator('tbody tr:not([aria-hidden]) td:nth-child(2)').allInnerTexts();
  // Newest first, like the cards.
  expect(await beanColumn()).toEqual(['Unused Lot', 'Finca Example']);

  const bean = table.getByRole('columnheader', { name: 'Bean', exact: true });
  await bean.getByRole('button').click();
  await expect(bean).toHaveAttribute('aria-sort', 'ascending');
  expect(await beanColumn()).toEqual(['Finca Example', 'Unused Lot']);
  const dose = table.getByRole('columnheader', { name: 'Dose (g)', exact: true });
  await dose.getByRole('button').click();
  await dose.getByRole('button').click();
  expect(await beanColumn()).toEqual(['Unused Lot', 'Finca Example']);

  // The layout is remembered, and a row opens the brew.
  await page.reload();
  await page.getByRole('tab', { name: 'Brews 2' }).click();
  await expect(page.getByTestId('brew-table')).toBeVisible();
  await page
    .getByTestId('brew-table')
    .locator('tbody tr', { hasText: 'Finca Example' })
    .getByRole('button')
    .click();
  await expect(page.getByTestId('brew-dialog')).toBeVisible();
});

test('keeps long brew tables fast too', async ({ page }) => {
  const data = backupData();
  data.BREWS = Array.from({ length: 3000 }, (_, i) => ({
    bean: 'bean-used',
    mill: 'mill-1',
    method_of_preparation: 'prep-1',
    config: { uuid: `brew-${i}`, unix_timestamp: 1_700_000_000 + i * 60 },
  }));
  await openBackup(page, data);
  await page.getByRole('tab', { name: 'Brews 3000' }).click();
  await page.getByRole('button', { name: 'Grid' }).click();
  const rows = page.getByTestId('brew-table').locator('tbody tr:not([aria-hidden])');
  await expect(rows.first()).toBeVisible();
  expect(await rows.count()).toBeLessThan(60);
});

// What each field is called, in the order the dialog shows them.
const fieldLabels = (dialog: Locator) =>
  dialog.locator('form input, form select, form textarea').evaluateAll((els) =>
    els.map((el) => {
      const label = el.closest('label');
      // A select's options are in its label too; the label's own text comes first.
      const text = [...(label?.childNodes ?? [])].find(
        (n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim(),
      );
      return text?.textContent?.trim() ?? '';
    }),
  );

test('shows the same fields in the same order when adding a bean by hand or from a URL', async ({ page }) => {
  await openBackup(page);
  await page.getByRole('button', { name: 'Add bean', exact: true }).click();
  const bean = page.getByTestId('bean-dialog');
  const byHand = await fieldLabels(bean);
  await page.keyboard.press('Escape');
  await expect(bean).toBeHidden();

  await page.getByRole('button', { name: 'Add bean from URL' }).click();
  const url = page.getByTestId('add-from-link');
  await url.getByRole('button', { name: 'Fill in by hand' }).click();
  const fromUrl = await fieldLabels(url);

  expect(byHand).toEqual(
    expect.arrayContaining(['Buy date', 'Best before', 'Freeze date', 'Rating (0 to 5)']),
  );
  expect(fromUrl).toEqual(byHand);
});

test('includes frozen beans with a Show frozen toggle and labels them', async ({ page }) => {
  const data = backupData();
  data.BEANS.push({
    ...data.BEANS[0],
    name: 'Icy Lot',
    frozenDate: '2026-03-01T10:00:00.000Z',
    config: { uuid: 'bean-icy', unix_timestamp: 1_700_200_000 },
  });
  await openBackup(page, data);
  const icy = page.getByRole('button', { name: /Icy Lot/ });
  await expect(page.getByRole('button', { name: /Finca Example/ })).toBeVisible();
  // Hidden until asked for, like archived beans.
  await expect(icy).toBeHidden();

  const show = page.getByRole('button', { name: 'Show frozen' });
  // On a phone the switch folds behind the Filters button.
  const filters = page.locator('button[aria-controls="bean-filters"]');
  if (await filters.isVisible()) {
    await expect(show).toBeHidden();
    await filters.click();
  }
  await expect(show).toHaveAttribute('aria-pressed', 'false');
  await show.click();
  await expect(show).toHaveAttribute('aria-pressed', 'true');
  await expect(icy).toBeVisible();
  await expect(page.getByRole('button', { name: /Finca Example/ })).toBeVisible();

  // The label is in the row, in both layouts.
  for (const layout of ['Cards', 'Grid']) {
    await page.getByRole('button', { name: layout }).click();
    await expect(page.getByRole('img', { name: 'Frozen' })).toBeVisible();
  }
  await show.click();
  await expect(icy).toBeHidden();
});

test('hides brews of archived and frozen beans until their switches are on', async ({ page }) => {
  const data = backupData();
  const brew = data.BREWS[0];
  data.BEANS.push(
    {
      ...data.BEANS[0],
      name: 'Icy Lot',
      frozenDate: '2026-03-01T10:00:00.000Z',
      config: { uuid: 'bean-icy', unix_timestamp: 1_700_200_000 },
    },
    {
      ...data.BEANS[0],
      name: 'Old Lot',
      finished: true,
      config: { uuid: 'bean-old', unix_timestamp: 1_700_300_000 },
    },
  );
  data.BREWS.push(
    { ...brew, bean: 'bean-icy', config: { uuid: 'brew-icy', unix_timestamp: 1_700_200_000 } },
    { ...brew, bean: 'bean-old', config: { uuid: 'brew-old', unix_timestamp: 1_700_300_000 } },
  );
  await openBackup(page, data);
  await page.getByRole('tab', { name: 'Brews 3' }).click();
  const count = page.getByTestId('brews-count');
  // Hidden by default, like the beans themselves.
  await expect(count).toHaveText('Showing 1 of 3');
  await expect(page.getByRole('button', { name: 'Clear filters' })).toBeHidden();

  const toggle = page.locator('button[aria-controls="brew-filters"]');
  const phone = await toggle.isVisible();
  if (phone) {
    await expect(toggle).toHaveText('Filters');
    await toggle.click();
  }
  const frozen = page.getByRole('button', { name: 'Show frozen' });
  const archived = page.getByRole('button', { name: 'Show archived' });
  await expect(frozen).toHaveAttribute('aria-pressed', 'false');
  await expect(archived).toHaveAttribute('aria-pressed', 'false');
  await frozen.click();
  await expect(count).toHaveText('Showing 2 of 3');
  await archived.click();
  await expect(count).toHaveText('Showing 3 of 3');
  if (phone) await expect(toggle).toHaveText('Filters: 2');

  // Their beans' state shows as icon badges, in both layouts.
  for (const layout of ['Cards', 'Grid']) {
    await page.getByRole('button', { name: layout }).click();
    await expect(page.getByRole('img', { name: 'Frozen' })).toHaveCount(1);
    await expect(page.getByRole('img', { name: 'Archived' })).toHaveCount(1);
  }

  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(count).toHaveText('Showing 1 of 3');
});

test('leads the bean table with roast date and buy date, and the brew table with brew date', async ({
  page,
}) => {
  await openBackup(page);
  await page.getByRole('button', { name: 'Grid' }).click();
  const beanHeaders = page.getByTestId('bean-grid').getByRole('columnheader');
  await expect(beanHeaders.nth(0)).toHaveText('Roast date');
  await expect(beanHeaders.nth(1)).toHaveText('Buy date');
  await expect(beanHeaders.nth(2)).toHaveText('Name');

  await page.getByRole('tab', { name: /^Brews/ }).click();
  await expect(page.getByTestId('brew-table').getByRole('columnheader').first()).toHaveText('Brew date');
});

test('shows the roast type, not the degree of roast, in the bean table', async ({ page }) => {
  const data = backupData();
  data.BEANS[0] = { ...data.BEANS[0], bean_roasting_type: 'ESPRESSO' };
  await openBackup(page, data);
  await page.getByRole('button', { name: 'Grid' }).click();
  const table = page.getByTestId('bean-grid');
  await expect(table.getByRole('columnheader', { name: 'Degree of roast' })).toHaveCount(0);
  const header = table.getByRole('columnheader', { name: 'Roast type', exact: true });
  await expect(header).toBeVisible();
  await expect(table.locator('tbody tr', { hasText: 'Finca Example' })).toContainText('Espresso');
  await header.getByRole('button').click();
  await expect(header).toHaveAttribute('aria-sort', 'ascending');
});

test('keeps the cards or table choice when switching between Beans and Brews', async ({ page }) => {
  await openBackup(page);
  await page.getByRole('button', { name: 'Cards' }).click();
  await page.getByRole('tab', { name: 'Brews 1' }).click();
  await expect(page.getByTestId('brew-cards')).toBeVisible();

  await page.getByRole('button', { name: 'Grid' }).click();
  await expect(page.getByTestId('brew-table')).toBeVisible();
  await page.getByRole('tab', { name: /^Beans/ }).click();
  await expect(page.getByTestId('bean-grid')).toBeVisible();

  await page.reload();
  await page.getByRole('tab', { name: 'Brews 1' }).click();
  await expect(page.getByTestId('brew-table')).toBeVisible();
});

test('blocks deleting a bean that brews use and offers to archive it', async ({ page }) => {
  await openBackup(page);
  await page.getByRole('button', { name: /Finca Example/ }).click();
  const dialog = page.getByTestId('bean-dialog');
  await dialog.getByRole('button', { name: 'Delete' }).click();
  const confirm = page.getByTestId('confirm-delete');
  await expect(confirm).toContainText("can't be deleted because brews use it (brews: 1)");
  await expect(page.getByRole('alertdialog', { name: 'Still in use' })).toBeVisible();
  await confirm.getByRole('button', { name: 'Archive' }).click();
  await expect(dialog).toBeHidden();

  await expect(page.getByRole('button', { name: /Finca Example/ })).toBeHidden();
  // On a phone the switches fold behind the Filters button with the date filters.
  const showArchived = page.getByRole('button', { name: 'Show archived' });
  const toggle = page.locator('button[aria-controls="bean-filters"]');
  if (await toggle.isVisible()) {
    await expect(showArchived).toBeHidden();
    await toggle.click();
  }
  await showArchived.click();
  await expect(page.getByRole('button', { name: /Finca Example/ })).toBeVisible();
  if (await toggle.isVisible()) await expect(toggle).toHaveText('Filters: 1');
});

test('deletes a bean no brew uses', async ({ page }) => {
  await openBackup(page);
  await page.getByRole('button', { name: /Unused Lot/ }).click();
  const dialog = page.getByTestId('bean-dialog');
  await dialog.getByRole('button', { name: 'Delete' }).click();
  const confirm = page.getByTestId('confirm-delete');
  await expect(page.getByRole('alertdialog')).toContainText('Delete this bean?');
  await expect(page.getByRole('alertdialog', { name: 'Delete for good?' })).toBeVisible();
  await confirm.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('button', { name: /Unused Lot/ })).toBeHidden();
  await expect(page.getByRole('tab', { name: 'Beans 1' })).toBeVisible();
});

test('searches and switches between cards and grid', async ({ page }) => {
  await openBackup(page);
  await page.getByRole('button', { name: 'Cards' }).click();
  await expect(page.getByTestId('bean-cards')).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search beans' }).fill('other');
  await expect(page.getByRole('button', { name: /Unused Lot/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Finca Example/ })).toBeHidden();

  await page.getByRole('button', { name: 'Grid' }).click();
  await expect(page.getByTestId('bean-grid')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('bean-grid')).toBeVisible();
});

test('restores unsaved work after a reload', async ({ page }) => {
  await openBackup(page);
  await renameUnusedLot(page, 'Renamed Lot');

  await page.reload();
  await expect(page.getByText('Restored the backup you were editing.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Renamed Lot/ })).toBeVisible();
  await expect(page.getByTestId('save-state')).toHaveText('Unsaved changes');
});

test('asks before a shared backup replaces unsaved changes', async ({ page }) => {
  await waitForServiceWorker(page);
  await openBackup(page);
  await renameUnusedLot(page, 'Renamed Lot');
  const shared = { file: { name: 'other.zip', mimeType: 'application/zip', bytes: [...backupZip()] } };

  await sharePost(page, shared);
  const prompt = page.getByRole('alertdialog');
  await expect(prompt).toContainText('Opening other.zip replaces them.');
  await prompt.getByRole('button', { name: 'Keep editing' }).click();
  await expect(page.getByRole('button', { name: /Renamed Lot/ })).toBeVisible();

  await sharePost(page, shared);
  await page.getByRole('alertdialog').getByRole('button', { name: 'Replace' }).click();
  await expect(page.getByRole('button', { name: /Unused Lot/ })).toBeVisible();
  await expect(page.getByTestId('save-state')).toBeHidden();
});

/** Puts a draft in storage that fails the app's check. */
async function storeBrokenDraft(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('beans-editor');
        request.onupgradeneeded = () => request.result.createObjectStore('drafts');
        request.onsuccess = () => {
          const tx = request.result.transaction('drafts', 'readwrite');
          tx.objectStore('drafts').put({ version: 1, data: { BEANS: 'broken' } }, 'draft');
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        };
      }),
  );
}

test('offers to download stored work that no longer passes the check', async ({ page }) => {
  await waitForServiceWorker(page);
  await storeBrokenDraft(page);
  await page.reload();
  const banner = page.getByTestId('invalid-draft');
  await expect(banner).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    banner.getByRole('button', { name: 'Download what was saved' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('beans-editor-unsaved-work.json');
  await banner.getByRole('button', { name: 'Start fresh' }).click();
  await expect(banner).toBeHidden();
  await page.reload();
  await expect(page.getByTestId('invalid-draft')).toBeHidden();
});

test('starting fresh leaves the backup opened in the meantime alone', async ({ page }) => {
  await waitForServiceWorker(page);
  await storeBrokenDraft(page);
  await page.reload();
  const banner = page.getByTestId('invalid-draft');
  await expect(banner).toBeVisible();
  await openBackup(page);
  await renameUnusedLot(page, 'Renamed Lot');

  // Opening a backup doesn't overwrite what couldn't be read: it's still offered after a reload.
  await page.reload();
  await expect(banner).toBeVisible();
  await banner.getByRole('button', { name: 'Start fresh' }).click();
  await expect(banner).toBeHidden();
  await expect(page.getByRole('button', { name: /Renamed Lot/ })).toBeVisible();
});

/** Headless tabs never go to the background, so this fires what the browser would. */
async function setVisibility(page: Page, state: 'hidden' | 'visible') {
  await page.evaluate((value) => {
    Object.defineProperty(document, 'visibilityState', { value, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
}

test('an old tab does not bring back its version of a backup edited in another tab', async ({
  page,
  context,
}) => {
  await openBackup(page);
  await expect.poll(async () => (await storedDraft(page))?.data.BEANS.length).toBe(2);
  const other = await context.newPage();
  await other.goto('/');
  await renameUnusedLot(other, 'Renamed Lot');

  await setVisibility(page, 'hidden');
  await setVisibility(page, 'visible');
  const conflict = page.getByTestId('draft-conflict');
  await expect(conflict).toBeVisible();
  expect((await storedDraft(page))?.data.BEANS.map((bean) => bean.name)).toContain('Renamed Lot');

  await conflict.getByRole('button', { name: 'Load the newer version' }).click();
  await expect(conflict).toBeHidden();
  await expect(page.getByRole('button', { name: /Renamed Lot/ })).toBeVisible();
  await expect(page.getByTestId('save-state')).toHaveText('Unsaved changes');
});

test('keeps the version open here when the user picks it over the other tab’s', async ({ page, context }) => {
  await openBackup(page);
  await expect.poll(async () => (await storedDraft(page))?.data.BEANS.length).toBe(2);
  const other = await context.newPage();
  await other.goto('/');
  await renameUnusedLot(other, 'From the other tab');

  await page.getByRole('button', { name: /Unused Lot/ }).click();
  await page.getByTestId('bean-dialog').getByLabel('Name').fill('From here');
  await page.getByTestId('bean-dialog').getByRole('button', { name: 'Save' }).click();
  await page.getByTestId('draft-conflict').getByRole('button', { name: 'Keep this one' }).click();
  await expect
    .poll(async () => (await storedDraft(page))?.data.BEANS.map((bean) => bean.name))
    .toContain('From here');
});

test('edits a brew and deletes another', async ({ page }) => {
  const data = backupData();
  data.BREWS.push({
    bean: 'bean-unused',
    mill: 'mill-1',
    method_of_preparation: 'prep-1',
    config: { uuid: 'brew-2', unix_timestamp: 1_700_100_000 },
  });
  await openBackup(page, data);
  await page.getByRole('tab', { name: 'Brews 2' }).click();
  await page.getByRole('button', { name: 'Cards' }).click();
  await expect(page.getByTestId('brews-count')).toHaveText('Showing 2 of 2');

  // Phones fold the filters behind a toggle; wider screens always show them.
  const toggle = page.locator('button[aria-controls="brew-filters"]');
  if (await toggle.isVisible()) await toggle.click();
  await page.getByRole('combobox', { name: /^Bean/ }).selectOption({ label: 'Unused Lot' });
  await expect(page.getByTestId('brews-count')).toHaveText('Showing 1 of 2');
  if (await toggle.isVisible()) await expect(toggle).toHaveText('Filters: 1');
  await page.getByRole('button', { name: 'Clear filters' }).click();

  await page.getByRole('listitem').filter({ hasText: 'Finca Example' }).getByRole('button').click();
  const dialog = page.getByTestId('brew-dialog');
  await dialog.getByLabel('Grind size').fill('18');
  await dialog.getByLabel('Dose (g)').fill('15.5');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole('listitem').filter({ hasText: 'Unused Lot' }).getByRole('button').click();
  await dialog.getByRole('button', { name: 'Delete' }).click();
  const confirm = page.getByTestId('confirm-delete');
  await expect(confirm).toContainText('Delete this');
  await confirm.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('tab', { name: 'Brews 1' })).toBeVisible();

  const brews = (await downloadBackup(page))['BREWS'];
  expect(brews).toEqual([{ ...data.BREWS[0], grind_size: '18', grind_weight: 15.5 }]);
});

test('lines the brew filters up on one row on wide screens, dates first', async ({ page }) => {
  await openBackup(page);
  await page.getByRole('tab', { name: /^Brews/ }).click();
  const toggle = page.locator('button[aria-controls="brew-filters"]');
  if (await toggle.isVisible()) await toggle.click();

  const labels = ['Brew date from', 'Brew date to', 'Bean', 'Method', 'Grinder'];
  const boxes = await Promise.all(
    labels.map((name) =>
      page.locator('#brew-filters > label').filter({ hasText: name }).first().boundingBox(),
    ),
  );
  const xs = boxes.map((box) => box!.x);
  const ys = boxes.map((box) => box!.y);
  if (await toggle.isVisible()) {
    // Phones stack them, still in this order.
    expect(ys).toEqual([...ys].sort((a, b) => a - b));
  } else {
    expect(new Set(ys).size).toBe(1);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
  }
});

test('keeps long brew lists fast by rendering only the rows in view', async ({ page }) => {
  const data = backupData();
  data.BREWS = Array.from({ length: 3000 }, (_, i) => ({
    bean: 'bean-used',
    mill: 'mill-1',
    method_of_preparation: 'prep-1',
    note: `brew number ${i}`,
    config: { uuid: `brew-${i}`, unix_timestamp: 1_700_000_000 + i * 60 },
  }));
  await openBackup(page, data);
  await page.getByRole('tab', { name: 'Brews 3000' }).click();
  await page.getByRole('button', { name: 'Cards' }).click();
  const list = page.getByRole('list', { name: 'Brews' });
  await expect(list.getByRole('listitem').first()).toBeVisible();
  expect(await list.getByRole('listitem').count()).toBeLessThan(60);

  await page.getByRole('searchbox', { name: 'Search brews' }).fill('number 2999');
  await expect(page.getByTestId('brews-count')).toHaveText('Showing 1 of 3000');
});

test('guards grinders and methods that brews use, and offers no way to add a grinder', async ({ page }) => {
  await openBackup(page);
  await page.getByRole('tab', { name: 'Grinders 1' }).click();
  await expect(page.getByRole('button', { name: /^Add grinder/ })).toBeHidden();
  const dialog = page.getByTestId('gear-dialog');

  await page.getByRole('button', { name: /^Grinder/ }).click();
  await dialog.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByTestId('confirm-delete')).toContainText('brews use it (brews: 1)');
  await page.getByTestId('confirm-delete').getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByTestId('confirm-delete')).toBeHidden();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).last().click();

  await page.getByRole('tab', { name: 'Methods 1' }).click();
  await page.getByRole('button', { name: /V60/ }).click();
  await dialog.getByLabel('Name').fill('V60 02');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: /V60 02/ })).toBeVisible();

  const json = await downloadBackup(page);
  expect(json['PREPARATION']).toEqual([
    { name: 'V60 02', config: { uuid: 'prep-1', unix_timestamp: 1_700_000_000 } },
  ]);
  expect((json['MILL'] as { name: string }[]).map((g) => g.name)).toEqual(['Grinder']);
});

test('keeps the search and filters of each section while moving between sections', async ({ page }) => {
  await openBackup(page, backupData());
  await page.getByPlaceholder('Search beans').fill('Finca');
  await page.getByRole('tab', { name: /^Brews/ }).click();
  await page.getByPlaceholder('Search brews').fill('zzz');
  await page.getByRole('tab', { name: /^Grinders/ }).click();
  await page.getByPlaceholder('Search grinders').fill('mill');
  await page.getByRole('tab', { name: /^Beans/ }).click();
  await expect(page.getByPlaceholder('Search beans')).toHaveValue('Finca');
  await page.getByRole('tab', { name: /^Brews/ }).click();
  await expect(page.getByPlaceholder('Search brews')).toHaveValue('zzz');
  await page.getByRole('tab', { name: /^Grinders/ }).click();
  await expect(page.getByPlaceholder('Search grinders')).toHaveValue('mill');
});

test('marks archived grinders and methods with an icon badge only', async ({ page }) => {
  const base = backupData();
  const data = {
    ...base,
    MILL: [
      ...(base.MILL as unknown[]),
      { name: 'Old Grinder', finished: true, config: { uuid: 'mill-old', unix_timestamp: 1_700_000_000 } },
    ],
    PREPARATION: [
      ...(base.PREPARATION as unknown[]),
      { name: 'Old Method', finished: true, config: { uuid: 'prep-old', unix_timestamp: 1_700_000_000 } },
    ],
  };
  await openBackup(page, data);
  for (const tab of [/^Grinders/, /^Methods/]) {
    await page.getByRole('tab', { name: tab }).click();
    await page.getByRole('button', { name: 'Show archived' }).click();
    await expect(page.getByRole('img', { name: 'Archived' })).toHaveCount(1);
    // The badge carries no visible word.
    await expect(page.getByText('Archived', { exact: true })).toHaveCount(0);
  }
});

test('asks before closing a backup that has unsaved edits', async ({ page }) => {
  await openBackup(page);
  // Nothing edited: closing needs no question.
  await page.getByRole('button', { name: 'Close backup' }).click();
  await expect(page.getByTestId('backup-editor')).toHaveCount(0);

  await openBackup(page);
  await renameUnusedLot(page, 'Renamed Lot');
  await page.getByRole('button', { name: 'Close backup' }).click();
  const alert = page.getByRole('alertdialog');
  await expect(alert).toContainText('Close without downloading?');
  await alert.getByRole('button', { name: 'Keep editing' }).click();
  await expect(page.getByRole('button', { name: /Renamed Lot/ })).toBeVisible();

  await page.getByRole('button', { name: 'Close backup' }).click();
  await alert.getByRole('button', { name: 'Close backup' }).click();
  await expect(page.getByTestId('backup-editor')).toHaveCount(0);
  await expect.poll(() => storedDraft(page)).toBeUndefined();
  await page.reload();
  await expect(page.getByTestId('backup-editor')).toHaveCount(0);
});

test('asks before Escape or a tap outside throws away what was typed in a dialog', async ({ page }) => {
  await openBackup(page);
  const dialog = page.getByTestId('bean-dialog');
  await page.getByRole('button', { name: /Unused Lot/ }).click();
  // Untouched: Escape just closes it.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  await page.getByRole('button', { name: /Unused Lot/ }).click();
  await dialog.getByLabel('Name').fill('Typed but not saved');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('alertdialog', { name: 'Discard your changes?' })).toBeVisible();
  await expect(page.getByTestId('confirm-discard')).toBeVisible();
  await page.getByRole('button', { name: 'Keep editing' }).click();
  await expect(dialog.getByLabel('Name')).toHaveValue('Typed but not saved');

  await page.mouse.click(4, 4);
  await expect(page.getByTestId('confirm-discard')).toBeVisible();
  await page.getByRole('button', { name: 'Discard changes' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: /Unused Lot/ })).toBeVisible();
});

test('the brew dialog asks before discarding too, and links its errors to the fields', async ({ page }) => {
  await openBackup(page);
  await page.getByRole('tab', { name: /Brews/ }).click();
  await page
    .getByRole('button', { name: /Nov|Oct|Dec/ })
    .first()
    .click();
  const dialog = page.getByTestId('brew-dialog');
  await dialog.getByLabel('Dose (g)').fill('-3');
  await dialog.getByRole('button', { name: 'Save' }).click();
  const dose = dialog.getByLabel('Dose (g)');
  await expect(dose).toHaveAttribute('aria-invalid', 'true');
  const described = await dose.getAttribute('aria-describedby');
  await expect(page.locator(`#${described}`)).toContainText("Can't be negative");
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('confirm-discard')).toBeVisible();
});

test('opens a backup dropped anywhere on the page instead of leaving the app', async ({ page }) => {
  await openBackup(page);
  const other = {
    ...backupData(),
    BEANS: [{ name: 'Dropped Bean', config: { uuid: 'd1', unix_timestamp: 1 } }],
  };
  const bytes = [...backupZip(other)];
  const drop = () =>
    page.evaluate((b) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array(b)], 'dropped.zip', { type: 'application/zip' }));
      document.body.dispatchEvent(
        new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }),
      );
    }, bytes);

  // With edits waiting it asks first, like opening a file does.
  await renameUnusedLot(page, 'Renamed Lot');
  await drop();
  await expect(page.getByRole('alertdialog')).toContainText('Replace the open backup?');
  await page.getByRole('button', { name: 'Replace' }).click();
  await expect(page.getByRole('button', { name: /Dropped Bean/ })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
});

/** Drops a backup on the page, outside any drop zone. */
async function dropBackup(page: Page, data: object) {
  await page.evaluate(
    (bytes) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array(bytes)], 'dropped.zip', { type: 'application/zip' }));
      document.body.dispatchEvent(
        new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }),
      );
    },
    [...backupZip(data)],
  );
}

test('asks before a dropped backup replaces what is typed in an open dialog', async ({ page }) => {
  await openBackup(page);
  await page.getByRole('button', { name: /Unused Lot/ }).click();
  const dialog = page.getByTestId('bean-dialog');
  await dialog.getByLabel('Name').fill('Typed');
  const newer = backupData();
  newer.BEANS[1]!['note'] = 'Newer note';

  await dropBackup(page, newer);
  const prompt = page.getByRole('alertdialog');
  await expect(prompt).toContainText('Replace the open backup?');
  await prompt.getByRole('button', { name: 'Keep editing' }).click();
  await expect(dialog.getByLabel('Name')).toHaveValue('Typed');

  await dropBackup(page, newer);
  await prompt.getByRole('button', { name: 'Replace' }).click();
  // The dialog belonged to the old backup: saving it now would put the old record over the new one.
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: /Unused Lot/ }).click();
  await expect(dialog.getByLabel('Notes', { exact: true })).toHaveValue('Newer note');
});

test('starts with no filters when another backup replaces the open one', async ({ page }) => {
  await openBackup(page);
  await page.getByRole('searchbox', { name: 'Search beans' }).fill('unused');
  await expect(page.getByTestId('beans-count')).toHaveText('Showing 1 of 2');
  await dropBackup(page, {
    ...backupData(),
    BEANS: [{ name: 'Dropped Bean', config: { uuid: 'd1', unix_timestamp: 1 } }],
  });
  await expect(page.getByTestId('beans-count')).toHaveText('Showing 1 of 1');
  await expect(page.getByRole('searchbox', { name: 'Search beans' })).toHaveValue('');
});

test('keeps the add buttons beside the file bar, and search at the same height, in every section', async ({
  page,
}) => {
  await openBackup(page, backupData());
  const tops: number[] = [];
  for (const [tab, search] of [
    [/^Beans/, 'Search beans'],
    [/^Brews/, 'Search brews'],
    [/^Grinders/, 'Search grinders'],
    [/^Methods/, 'Search methods'],
  ] as const) {
    await page.getByRole('tab', { name: tab }).click();
    await expect(page.getByRole('button', { name: 'Add bean from URL' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add bean', exact: true })).toBeVisible();
    tops.push((await page.getByPlaceholder(search).boundingBox())!.y);
  }
  expect(new Set(tops.map(Math.round)).size).toBe(1);

  await page.getByRole('tab', { name: /^Brews/ }).click();
  await page.getByRole('button', { name: 'Add bean', exact: true }).click();
  await expect(page.getByTestId('bean-dialog')).toBeVisible();
});

test('a dismissed save picker keeps the unsaved flag', async ({ page }) => {
  await openBackup(page);
  await renameUnusedLot(page, 'Renamed Lot');
  const closeAsk = async () => {
    await page.getByRole('button', { name: 'Close backup' }).click();
    return page.getByRole('alertdialog');
  };

  // Save window dismissed: still unsaved.
  await page.evaluate(() => {
    (window as unknown as Record<string, unknown>).showSaveFilePicker = () =>
      Promise.reject(new DOMException('dismissed', 'AbortError'));
  });
  await page.getByRole('button', { name: 'Download backup' }).click();
  const alert = await closeAsk();
  await expect(alert).toContainText('Close without downloading?');
  await alert.getByRole('button', { name: 'Keep editing' }).click();

  // Save confirmed: the flag clears and closing needs no question.
  await page.evaluate(() => {
    (window as unknown as Record<string, unknown>).showSaveFilePicker = () =>
      Promise.resolve({ createWritable: async () => ({ write: async () => {}, close: async () => {} }) });
  });
  await page.getByRole('button', { name: 'Download backup' }).click();
  await expect(page.getByRole('button', { name: 'Close backup' })).toBeVisible();
  await page.getByRole('button', { name: 'Close backup' }).click();
  await expect(page.getByTestId('backup-editor')).toHaveCount(0);
});

test('keeps files in the zip it does not know, through a reload and an edit', async ({ page }) => {
  await openBackup(page, undefined, { 'Beanconqueror_Water_1.json': '[{"kept":true}]' });
  await renameUnusedLot(page, 'Renamed');
  await page.reload();
  await expect(page.getByRole('button', { name: /Renamed/ })).toBeVisible();
  const files = unzipSync(new Uint8Array(await downloadBytes(page)));
  expect(strFromU8(files['Beanconqueror_Water_1.json']!)).toBe('[{"kept":true}]');
});

test('warns when a part of the backup is missing, and keeps the rest', async ({ page }) => {
  const brew = JSON.stringify([{ config: { uuid: 'brew-late', unix_timestamp: 1_700_000_000 } }]);
  await openBackup(page, undefined, { 'Beanconqueror_Brews_2.json': brew });
  const alert = page.getByTestId('missing-files');
  await expect(alert).toContainText('Beanconqueror_Brews_1.json');
  await expect(page.getByRole('tab', { name: 'Brews 2' })).toBeVisible();
  await alert.getByRole('button', { name: 'Dismiss' }).click();
  await expect(alert).toBeHidden();
});

test('asks the browser to keep its storage once there is unsaved work', async ({ page }) => {
  await page.evaluate(() => {
    StorageManager.prototype.persist = () => {
      document.body.dataset['persist'] = String(Number(document.body.dataset['persist'] ?? 0) + 1);
      return Promise.resolve(true);
    };
  });
  await openBackup(page);
  const body = page.locator('body');
  await expect(body).not.toHaveAttribute('data-persist');
  await renameUnusedLot(page, 'Once');
  await expect(body).toHaveAttribute('data-persist', '1');
  await page.getByRole('button', { name: /Once/ }).click();
  await page.getByTestId('bean-dialog').getByLabel('Name').fill('Twice');
  await page.getByTestId('bean-dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: /Twice/ })).toBeVisible();
  await expect(body).toHaveAttribute('data-persist', '1');
});

test('has fields large enough for a phone not to zoom in on them', async ({ page, isMobile }) => {
  const smallest = isMobile ? 16 : 14;
  await openBackup(page);
  const sizes = () =>
    page
      .locator('input:not([type=checkbox], [type=file]), select, textarea')
      .evaluateAll((fields) => fields.map((field) => parseFloat(getComputedStyle(field).fontSize)));
  expect(Math.min(...(await sizes()))).toBeGreaterThanOrEqual(smallest);
  await page.getByRole('button', { name: /Unused Lot/ }).click();
  await expect(page.getByTestId('bean-dialog')).toBeVisible();
  expect(Math.min(...(await sizes()))).toBeGreaterThanOrEqual(smallest);
});

test('falls back to a plain download when the picked file can not be written', async ({ page }) => {
  await page.evaluate(() => {
    const fail = () => Promise.reject(new DOMException('The disk is full', 'AbortError'));
    const abort = () => {
      document.body.dataset['aborted'] = 'yes';
      return Promise.resolve();
    };
    Object.assign(window, {
      showSaveFilePicker: () =>
        Promise.resolve({
          createWritable: () => Promise.resolve({ write: fail, close: () => Promise.resolve(), abort }),
        }),
    });
  });
  await openBackup(page);
  await renameUnusedLot(page, 'Renamed');
  const backup = await downloadBackup(page);
  expect((backup['BEANS'] as { name: string }[]).map((bean) => bean.name)).toContain('Renamed');
  await expect(page.locator('body')).toHaveAttribute('data-aborted', 'yes');
  await expect(page.getByTestId('save-state')).toHaveCount(0);
});
