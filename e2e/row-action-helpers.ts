import { expect, type Locator, type Page } from '@playwright/test';

type Mode = 'count' | 'click' | 'press';

async function scanRowMenus(page: Page, scope: Locator, name: string, mode: Mode): Promise<number> {
  const item = page.getByRole('menuitem', { name, exact: true });
  let count = 0;

  for (const menu of await scope.getByRole('button', { name: 'Actions', exact: true }).all()) {
    await (mode === 'press' ? menu.press('Enter') : menu.click());
    await expect(page.getByRole('menu')).toBeVisible();
    const found = await item.count();

    if (found > 0 && mode !== 'count') {
      await (mode === 'press' ? item.press('Enter') : item.click());

      return found;
    }

    count += found;
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);
  }

  return count;
}

export function rowActionCount(page: Page, name: string, scope: Locator = page.locator('tbody')) {
  return scanRowMenus(page, scope, name, 'count');
}

export async function clickRowAction(page: Page, name: string, scope: Locator = page.locator('tbody'), mode: Exclude<Mode, 'count'> = 'click') {
  await expect.poll(() => rowActionCount(page, name, scope)).toBeGreaterThan(0);
  await scanRowMenus(page, scope, name, mode);
}
