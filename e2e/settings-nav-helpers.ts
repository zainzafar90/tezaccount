import { expect, type Page } from '@playwright/test';

async function openMobileNav(page: Page): Promise<void> {
  const width = page.viewportSize()?.width ?? 1440;

  if (width >= 1024) {
    return;
  }

  await page.getByRole('button', { name: 'Open navigation' }).click();
}

export async function enterSettings(page: Page): Promise<void> {
  await openMobileNav(page);
  await page.locator('[data-settings-entry="true"]:visible').click();
  await expect(page).toHaveURL(/\/settings/);
}

export async function pickSettingsLink(page: Page, label: string): Promise<void> {
  await openMobileNav(page);

  const sidebar = page.locator('[data-settings-sidebar="true"]:visible');

  await sidebar.getByRole('button', { name: label, exact: true }).click();
}

export async function leaveSettings(page: Page): Promise<void> {
  await openMobileNav(page);
  await page.locator('[data-settings-sidebar="true"]:visible').getByRole('button', { name: 'Leave settings' }).click();
}

export async function openSidebarSearch(page: Page): Promise<void> {
  await openMobileNav(page);
  await page.getByRole('button', { name: /^Search/ }).filter({ visible: true }).click();
}
