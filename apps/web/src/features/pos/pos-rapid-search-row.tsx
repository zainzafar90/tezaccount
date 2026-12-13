import { useId, useRef, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { ScanBarcode } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../components/ui/cn';
import { PosRapidResults, rapidOptionId } from './pos-rapid-results';
import { RAPID_TD } from './pos-rapid-entry-row';
import { usePosFlyoutAnchor } from './use-pos-flyout-anchor';
import type { PosRapidEntryController } from './use-pos-rapid-entry';

export interface PosRapidSearchRowProps {
  entry: PosRapidEntryController;
  searchInputRef: RefObject<HTMLInputElement | null>;
}

const SEARCH_INPUT = 'h-8 w-full rounded-md bg-ui-bg-field ps-8 pe-2.5 text-sm text-ui-fg-base outline-none transition-[background-color,box-shadow] duration-150 placeholder:text-ui-fg-muted hover:bg-ui-bg-field-hover';

export function PosRapidSearchRow({ entry, searchInputRef }: PosRapidSearchRowProps) {
  const { t } = useTranslation('pos');
  const listId = useId();
  const anchorRef = useRef<HTMLDivElement | null>(null);
  const { search } = entry;
  const flyoutStyle = usePosFlyoutAnchor(anchorRef, search.isOpen);
  const activeOption = search.isOpen && search.items[search.activeIndex] ? rapidOptionId(listId, search.activeIndex) : undefined;
  const isInvalid = entry.shownIssue?.kind === 'search';

  return (
    <tr data-pos-rapid-new-row="true" className="bg-ui-bg-base">
      <td className={RAPID_TD}>
        <div ref={anchorRef} className="relative">
          <ScanBarcode aria-hidden="true" className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-ui-fg-muted" />
          <input
            ref={searchInputRef}
            type="text"
            role="combobox"
            autoComplete="off"
            data-pos-search="true"
            aria-label={t('rapid.searchLabel')}
            aria-autocomplete="list"
            aria-expanded={search.isOpen}
            aria-controls={search.isOpen ? listId : undefined}
            aria-activedescendant={activeOption}
            aria-invalid={isInvalid || undefined}
            placeholder={t('rapid.searchPlaceholder')}
            value={search.text}
            onChange={(event) => entry.changeSearch(event.target.value)}
            onKeyDown={entry.handleSearchKeyDown}
            onFocus={() => search.setOpen(search.text.length > 0)}
            onBlur={() => search.setOpen(false)}
            className={cn(SEARCH_INPUT, isInvalid ? 'shadow-borders-error' : 'shadow-borders-base focus:shadow-borders-interactive-with-active')}
          />
        </div>
        {flyoutStyle && createPortal(
          <PosRapidResults
            id={listId} style={flyoutStyle} items={search.items} activeIndex={search.activeIndex} query={search.term}
            hasTerm={search.term.length > 0} isSearching={search.isSearching} onPick={search.pick} onHover={search.hover}
          />,
          document.body
        )}
      </td>
      <td className={cn(RAPID_TD, 'text-end')}>
        {search.qty > 1 && (
          <span data-pos-rapid-multiplier="true" className="font-mono-num text-sm font-medium text-ui-fg-interactive">
            ×{search.qty}
          </span>
        )}
      </td>
      <td className={RAPID_TD} />
      <td className={RAPID_TD} />
      <td className={RAPID_TD} />
    </tr>
  );
}
