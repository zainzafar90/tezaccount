import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { cn } from '../../components/ui/cn';
import { FLYOUT_OPTION, FLYOUT_PANEL } from '../../components/ui/field-styles';
import type { SearchProductHit } from '../masters/masters-search.api';

export interface PosRapidResultsProps {
  id: string;
  style: CSSProperties;
  items: SearchProductHit[];
  activeIndex: number;
  query: string;
  hasTerm: boolean;
  isSearching: boolean;
  onPick: (prod: SearchProductHit) => void;
  onHover: (index: number) => void;
}

export function rapidOptionId(listId: string, index: number): string {
  return `${listId}-${index}`;
}

export function PosRapidResults({ id, style, items, activeIndex, query, hasTerm, isSearching, onPick, onHover }: PosRapidResultsProps) {
  const { t } = useTranslation('pos');
  let status: string | null = null;

  if (!hasTerm) {
    status = t('rapid.typeToSearch');
  } else if (isSearching) {
    status = t('rapid.searching');
  } else if (items.length === 0) {
    status = t('rapid.noMatches', { query });
  }

  return (
    <div
      data-pos-rapid-results="true"
      style={style}
      className={cn(FLYOUT_PANEL, 'fixed z-50 overflow-y-auto')}
      onMouseDown={(event) => event.preventDefault()}
    >
      <ul role="listbox" id={id} aria-label={t('rapid.searchLabel')} aria-busy={isSearching || undefined}>
        {items.map((prod, index) => {
          const isActive = index === activeIndex;
          const isService = prod.productType === 'service';

          return (
            <li
              key={prod.id}
              id={rapidOptionId(id, index)}
              role="option"
              aria-selected={isActive}
              data-focus={isActive ? '' : undefined}
              data-pos-rapid-option={prod.id}
              onMouseEnter={() => onHover(index)}
              onClick={() => onPick(prod)}
              className={cn(FLYOUT_OPTION, 'justify-between gap-3', isSearching && 'opacity-60')}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{prod.name}</span>
                <span className="flex items-center gap-1.5 text-xs text-ui-fg-muted">
                  <span className="font-mono-num">{prod.code}</span>
                  <span aria-hidden="true">·</span>
                  {isService ? (
                    <span className="rounded-sm border border-ui-tag-blue-border bg-ui-tag-blue-bg px-1 text-[11px] font-medium text-ui-tag-blue-text">
                      {t('rapid.service')}
                    </span>
                  ) : (
                    <span>{t('page.inStock', { stock: prod.stockOnHand })}</span>
                  )}
                </span>
              </span>
              <span className="shrink-0 font-mono-num font-medium text-ui-fg-base" dir="ltr">
                {formatDisplayCurrency(prod.salePrice, '')}
              </span>
            </li>
          );
        })}
      </ul>
      {status && (
        <p role="status" className="px-2 py-1.5 text-sm text-ui-fg-muted">
          {status}
        </p>
      )}
    </div>
  );
}
