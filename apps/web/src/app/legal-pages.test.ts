import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

function publicPage(name: string) {
  return readFileSync(new URL(`../../public/${name}`, import.meta.url), 'utf8');
}

describe('public legal pages', () => {
  it.each(['privacy.html', 'delete-account.html'])('%s is static, styled and gives the support contact', (name) => {
    const html = publicPage(name);

    expect(html).toMatch(/^<!doctype html>/);
    expect(html).toContain('<link rel="stylesheet" href="/legal.css">');
    expect(html).toContain('mailto:support@tezaccount.com');
    expect(html).not.toContain('<script');
  });

  it('links privacy and deletion pages to each other', () => {
    expect(publicPage('privacy.html')).toContain('href="/delete-account.html"');
    expect(publicPage('delete-account.html')).toContain('href="/privacy.html"');
  });
});
