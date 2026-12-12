import { expect, test, type Page } from '@playwright/test';
import { attachBrowserErrorGuards } from './e2e-helpers.js';

function messaging(page: Page) {
  const dialog = page.getByRole('dialog', { name: 'Messaging & credits' });
  const button = (name: string) => dialog.getByRole('button', { name, exact: true });
  const select = async (field: string, choice: string) => {
    await dialog.getByLabel(field, { exact: true }).click();
    await page.getByRole('option', { name: choice, exact: true }).click();
  };

  return { dialog, button, select };
}

for (const width of [375, 1440]) {
  test('Organization messaging preferences and local preview at ' + width, async ({ page }, info) => {
    const guard = attachBrowserErrorGuards(page);
    const events: string[] = [];

    page.on('request', req => {
      const path = new URL(req.url()).pathname;

      if (req.method() === 'POST' && path.startsWith('/api/platform/')) {
        events.push(path);
      }
    });
    await page.addInitScript(theme => localStorage.setItem('tezaccount-theme', theme), width === 375 ? 'dark' : 'light');
    await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
    await page.goto('/settings?settingsTab=import-plan');

    const open = page.getByRole('button', { name: 'Messaging & credits' });
    const { dialog, button, select } = messaging(page);
    const sample = 'Sample receipt ' + width;

    await open.press('Enter');
    await expect(dialog.getByText(/Local preview only/)).toBeVisible();
    await expect(button('Billing admin')).toHaveCount(0);
    await select('Preferred channel', 'TezAccount SMS');
    await select('Fallback channel', 'My SMS gateway');
    await dialog.getByLabel('Primary channel unavailable').check();
    await expect(dialog.getByRole('status')).toContainText('My SMS gateway');
    await expect(dialog.getByRole('status')).toContainText('0 credits used');
    await page.screenshot({ path: info.outputPath('messaging-route-' + width + '.png') });
    await button('Templates').click();
    await select('Document or event', 'Customer Receipt');
    await select('Language', 'Roman Urdu');
    await select('Trigger', 'Automatic');
    const message = dialog.getByRole('textbox', { name: 'Message', exact: true });

    await expect(button('Save preferences')).toBeDisabled();
    await message.fill('test '.repeat(350));
    await expect(message).toHaveValue('test '.repeat(320));
    await message.fill(sample);
    await button('Packages').click();
    await dialog.getByLabel('Low balance at or below').fill('12');
    await button('WhatsApp').click();
    await dialog.getByLabel('Low balance at or below').fill('3');
    await button('SMS').click();
    await expect(dialog.getByLabel('Low balance at or below')).toHaveValue('12');
    await button('Save preferences').dblclick();
    await expect(button('Save preferences')).toHaveCount(0);
    await expect(dialog.getByText('Low credit balance')).toBeVisible();
    expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath('messaging-package-' + width + '.png') });
    await button('Activity').click();
    await expect(dialog.getByText('No credit activity for this channel.')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await page.reload();
    await open.click();
    await expect(dialog.getByLabel('Preferred channel')).toContainText('TezAccount SMS');
    await button('Templates').click();
    await button('Customer Receipt · roman').click();
    await expect(dialog.getByRole('textbox', { name: 'Message', exact: true })).toHaveValue(sample);
    await select('Trigger', 'Disabled');
    await button('Delivery').click();
    await select('Preferred channel', 'Disabled');
    await button('Save preferences').click();
    await expect(button('Save preferences')).toHaveCount(0);
    expect(events).toEqual(['/api/platform/messaging/preferences', '/api/platform/messaging/preferences']);
    guard.assertClean();
  });
}

test('Billing drafts stay with their original channel in the admin view', async ({ page }) => {
  const guard = attachBrowserErrorGuards(page);
  const requests: string[] = [];

  await page.route('**/api/platform/messaging**', async route => {
    if (route.request().method() !== 'GET') {
      requests.push(route.request().url());

      return route.fulfill({ status: 409 });
    }

    const response = await route.fetch();
    const center = await response.json();
    const terms = {
      planCode: center.planCode, currency: center.currency, monthly: 10, rolloverMonths: 1, postpaid: null,
      packages: [{ code: 'Monthly', priceMinor: '12599', credits: 50, validDays: 60 }],
    };
    const wallet = { ...center.wallets.sms, terms, termsVersion: 1 };

    await route.fulfill({ response, json: { ...center, billingAdmin: true, wallets: { sms: wallet, whatsapp: wallet } } });
  });
  await page.goto('/settings?settingsTab=import-plan');
  await page.getByRole('button', { name: 'Messaging & credits' }).click();

  const { dialog, button, select } = messaging(page);
  const form = dialog.getByRole('group', { name: 'Record verified evidence' });

  await button('Billing admin').click();
  await select('Record type', 'Paid package');
  await form.getByLabel('Unique billing reference').fill('Sample');
  await form.getByLabel('Package code').click();
  await page.getByRole('option', { name: 'Monthly', exact: true }).click();
  await form.getByLabel('Paid amount in minor units').fill('12599');
  await expect(button('Record evidence')).toBeDisabled();
  await dialog.getByLabel('Payment date in Karachi').click();
  await page.getByRole('button', { name: /^Today / }).click();
  await expect(button('Record evidence')).toBeEnabled();
  await button('WhatsApp').click();
  await expect(form.getByLabel('Unique billing reference')).toHaveValue('');
  await expect(form.getByLabel('Paid amount in minor units')).toHaveCount(0);
  await expect(button('Record evidence')).toBeDisabled();
  await form.getByLabel('Billable units').fill('50');
  await button('SMS').click();
  await expect(form.getByLabel('Paid amount in minor units')).toHaveValue('12599');
  await expect(form.getByLabel('Unique billing reference')).toHaveValue('Sample');
  expect(requests).toHaveLength(0);
  guard.assertClean();
});
