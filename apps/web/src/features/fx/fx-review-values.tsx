import { useTranslation } from 'react-i18next';
import type { FxPartyPreview } from '@tezaccount/shared';

function formatted(value: string) {
  const [amount = '', fraction] = value.split('.');
  const grouped = amount.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

  return fraction ? grouped + '.' + fraction : grouped;
}

export function FxReviewValues({ preview }: { preview: FxPartyPreview }) {
  const { t } = useTranslation('fx');

  return (
    <div className="space-y-2" aria-live="polite">
      <h3 className="text-sm font-semibold text-ui-fg-base">{t('party.impact', { base: preview.baseCurrency })}</h3>
      {preview.rows.map((row, i) => (
        <div key={i} className="rounded-lg border border-ui-border-base p-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <strong className="break-all text-ui-fg-base">{row.partyName}</strong>
            <span className="font-mono-num">{row.currencyCode} {formatted(row.foreignBalance)} × {row.closingRate}</span>
          </div>
          <dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {[
              [t('party.book'), formatted(row.historicalBase)],
              [t('party.closing'), formatted(row.closingBase)],
              [t('page.gainLoss'), formatted(row.gainLoss)],
            ].map(([title, value]) => (
              <div key={title}>
                <dt className="text-xs text-ui-fg-subtle">{title}</dt>
                <dd className="break-all font-mono-num font-semibold text-ui-fg-base">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
}

export function hasFxDelta(preview: FxPartyPreview) {
  return preview.rows.some(row => /[1-9]/.test(row.gainLoss));
}
