import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { i18n } from '../i18n';
import { FALLBACK_SMART_SETTINGS } from '../features/settings/smart-settings.api';
import { CommandPalette } from './command-palette';

vi.mock('@headlessui/react', () => ({
  Dialog: ({ open, children }: { open: boolean; children: ReactNode }) => (open ? <div role="dialog">{children}</div> : null),
  DialogBackdrop: () => null,
  DialogPanel: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock('../features/auth/auth.queries', () => ({
  useSessionQuery: () => ({ data: { authenticated: true, hasOrganization: true, permissions: {} } }),
}));

vi.mock('./use-palette-search', () => ({
  usePaletteSearch: () => [],
}));

describe('CommandPalette accessibility and structure', () => {
  it('wires combobox aria-activedescendant to the highlighted option id', () => {
    const html = renderToStaticMarkup(
      <I18nextProvider i18n={i18n}>
        <CommandPalette
          isOpen
          modules={FALLBACK_SMART_SETTINGS.modules}
          onClose={vi.fn()}
          onNavigate={vi.fn()}
        />
      </I18nextProvider>
    );

    expect(html).toContain('role="combobox"');
    expect(html).toContain('aria-controls="command-palette-listbox"');
    expect(html).toContain('aria-activedescendant="command-palette-opt-0"');
    expect(html).toContain('id="command-palette-opt-0"');
  });
});
