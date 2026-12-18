import { useEffect, useState, type ComponentType } from 'react';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { reportClientException } from './client-error-reporter';
import type { CommandPaletteProps } from './command-palette';
import { SectionErrorBoundary } from './section-error-boundary';

export function LazyCommandPalette(props: CommandPaletteProps) {
  const { t } = useTranslation(['nav', 'common']);
  const [Palette, setPalette] = useState<ComponentType<CommandPaletteProps> | null>(null);
  const { isOpen, onClose } = props;

  useEffect(() => {
    if (!isOpen || Palette) {
      return;
    }

    let cancelled = false;

    void import('./command-palette')
      .then((mod) => {
        if (!cancelled) {
          setPalette(() => mod.CommandPalette);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          reportClientException({ source: 'react_boundary', error, componentStack: 'LazyCommandPalette' });
          toast.error(t('nav:shell.apiUnreachable'), {
            action: { label: t('common:actions.retry'), onClick: () => window.location.reload() },
          });
          onClose();
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, Palette, onClose, t]);

  if (!isOpen || !Palette) {
    return null;
  }

  return (
    <SectionErrorBoundary resetKey="palette" fallback={null} onError={onClose}>
      <Palette {...props} />
    </SectionErrorBoundary>
  );
}
