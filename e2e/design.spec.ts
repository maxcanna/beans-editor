import { expect, test, type Locator, type Page } from '@playwright/test';
import { backupData, backupZip } from './helpers';

async function openBackup(page: Page) {
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles({
    name: 'my-backup.zip',
    mimeType: 'application/zip',
    buffer: backupZip(backupData()),
  });
  await expect(page.getByTestId('backup-editor')).toBeVisible();
}

const height = async (control: Locator) => Math.round((await control.boundingBox())!.height);

/** The contrast between two of an element's colours, as WCAG counts it. */
const contrast = (control: Locator, line: 'border' | 'placeholder') =>
  control.evaluate((element, kind) => {
    const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
    const luminance = (color: string) => {
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data].map((value) => {
        const share = value / 255;
        return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const style = getComputedStyle(element);
    const back = luminance(style.backgroundColor);
    const front = luminance(
      kind === 'border' ? style.borderTopColor : getComputedStyle(element, '::placeholder').color,
    );
    return (Math.max(back, front) + 0.05) / (Math.min(back, front) + 0.05);
  }, line);

test('gives buttons and fields one height, big enough for a finger on touch devices', async ({ page }) => {
  await openBackup(page);
  const touch = await page.evaluate(() => matchMedia('(hover: none) or (pointer: coarse)').matches);
  const expected = touch ? 44 : 40;

  for (const name of ['Add bean from URL', 'Add bean', 'Download backup', 'Close backup'])
    expect(await height(page.getByRole('button', { name, exact: true })), name).toBe(expected);
  expect(await height(page.getByPlaceholder('Search beans'))).toBe(expected);
  const filters = page.getByRole('button', { name: 'Filters' });
  if (await filters.isVisible()) {
    expect(await height(filters)).toBe(expected);
    await filters.click();
  }
  expect(await height(page.getByLabel('Roast date from'))).toBe(expected);
  expect(await height(page.getByRole('group', { name: 'Layout' }))).toBe(expected);

  await page.getByRole('button', { name: /Unused Lot/ }).click();
  const dialog = page.getByTestId('bean-dialog');
  // The text field and the list beside it line up too.
  expect(await height(dialog.getByLabel('Roaster'))).toBe(expected);
  expect(await height(dialog.getByLabel('Roast type'))).toBe(expected);
  for (const name of ['Delete', 'Archive', 'Save'])
    expect(await height(dialog.getByRole('button', { name, exact: true })), name).toBe(expected);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`shows where to type in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await openBackup(page);
    const search = page.getByPlaceholder('Search beans');
    expect(await contrast(search, 'border')).toBeGreaterThanOrEqual(3);
    expect(await contrast(search, 'placeholder')).toBeGreaterThanOrEqual(4.5);
    await page.getByRole('button', { name: /Unused Lot/ }).click();
    const name = page.getByTestId('bean-dialog').getByLabel('Name');
    expect(await contrast(name, 'border')).toBeGreaterThanOrEqual(3);
  });
}

test('shows every column name in full in the bean table', async ({ page }) => {
  await openBackup(page);
  await page.getByRole('button', { name: 'Grid' }).click();
  const cut = await page
    .getByRole('columnheader')
    .evaluateAll((cells) =>
      cells.filter((cell) => cell.scrollWidth > cell.clientWidth).map((cell) => cell.textContent.trim()),
    );
  expect(cut).toEqual([]);
});

test('brings the open section into view in the tab strip', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openBackup(page);
  const tab = page.getByRole('tab', { name: /^Methods/ });
  await tab.focus();
  await tab.press('Enter');
  await expect(tab).toBeInViewport({ ratio: 0.99 });
});
