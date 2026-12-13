import { useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { formatMinor, minorStringToBigInt, minorToDecimalString, toMinor, type PosQuote } from '@tezaccount/shared';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/button';
import { Combobox } from '../../components/ui/combobox';
import { Input } from '../../components/ui/input';
import { useMastersSearch, type MastersSearchResponse, type SearchProductHit } from '../masters/masters-search.api';
import { addCartLine, rapidRateMinor } from './pos-cart-lines';
import type { PosCartLine } from './pos-cart-panel';
import type { PosCatalogKeyboardHandle } from './pos-keyboard-utils';
import { searchCachedProducts } from './pos-product-search';
import { usePosCustomerPrices } from './use-pos-customer-prices';

export interface RapidEntryProps {
  searchInputRef: RefObject<HTMLInputElement | null>;
  catalogNavRef: RefObject<PosCatalogKeyboardHandle | null>;
  cart: PosCartLine[];
  quote: PosQuote;
  orgId: string;
  customerId: string;
  priceListId: string;
  defaultPriceListId?: string;
  isOffline: boolean;
  locked: boolean;
  onEditing: (editing: boolean) => void;
  onAdd: (product: SearchProductHit, qty: number, epoch?: number, rate?: string) => void;
}

export function PosRapidEntry({
  searchInputRef, catalogNavRef, cart, quote, orgId, customerId, priceListId, defaultPriceListId, isOffline, locked, onEditing, onAdd,
}: RapidEntryProps) {
  const { t } = useTranslation('pos');
  const client = useQueryClient();
  const [term, setTerm] = useState('');
  const [picked, setPicked] = useState<SearchProductHit>();
  const [qty, setQty] = useState('1');
  const [rate, setRate] = useState('');
  const [editRate, setEditRate] = useState(false);
  const qtyRef = useRef<HTMLInputElement>(null);
  const query = useMastersSearch<SearchProductHit>('products', term, !isOffline, 40, { inStock: true, includeServices: true });
  const preview = usePosCustomerPrices(orgId, customerId, priceListId, picked ? addCartLine([], picked, 1) : [], isOffline, defaultPriceListId);
  const current = preview.pricedCart[0];
  const pending = !isOffline && (query.isPlaceholderData || query.isPending);
  const existing = cart.find(row => row.productId === picked?.id);
  const manual = rapidRateMinor(rate);
  const duplicate = existing && manual !== undefined && existing.manualRateMinor !== manual;
  const invalid = !/^[1-9]\d{0,7}$/.test(qty) || manual === null;
  const editing = Boolean(picked || term);
  const items = pending ? [] : query.data?.items ?? [];

  useLayoutEffect(() => {
    onEditing(editing);
  }, [editing, onEditing]);

  useLayoutEffect(() => {
    if (picked) {
      qtyRef.current?.focus();
      qtyRef.current?.select();
    } else if (!locked) {
      searchInputRef.current?.focus();
    }

    catalogNavRef.current = null;
  }, [picked, locked, searchInputRef, catalogNavRef]);

  function matches() {
    if (!isOffline) {
      return items;
    }

    const pages = client.getQueriesData<MastersSearchResponse<SearchProductHit>>({ queryKey: ['masters-search', 'products'] });

    return searchCachedProducts(pages.map(([, page]) => page?.items ?? []), term, 40);
  }

  const options = matches();

  function reset() {
    setTerm('');
    setPicked(undefined);
    setQty('1');
    setRate('');
  }

  function commit() {
    if (!picked || invalid || duplicate || locked || manual === null) {
      return;
    }

    onAdd(picked, Number(qty), undefined, manual);
    reset();
  }

  function advance(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) {
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      reset();
    } else if (event.key === 'Tab' || event.key === 'Enter') {
      if (editRate && event.currentTarget === qtyRef.current && event.key === 'Tab') {
        return;
      }

      event.preventDefault();
      commit();
    }
  }

  const effective = existing?.unitPriceMinor ?? current?.unitPriceMinor;
  const suggested = effective ? minorStringToBigInt(effective) : toMinor(current?.unitPrice ?? 0);

  return (
    <section className="ui-card min-h-0 min-w-0 overflow-auto" aria-label={t('rapid.title')}>
      <div className="flex items-center justify-between border-b border-ui px-4 py-3">
        <h2 className="font-medium">{t('rapid.title')}</h2>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={editRate} disabled={locked || Boolean(rate)} className="accent-emerald-700"
            onChange={event => setEditRate(event.target.checked)} />
          {t('rapid.edit')}
        </label>
      </div>
      <div className="grid grid-cols-2 items-end gap-2 p-4 xl:grid-cols-[minmax(0,1fr)_4rem_6rem_auto]">
        <div className="col-span-2 min-w-0 xl:col-span-1">
          <Combobox id="pos-rapid-product" inputRef={searchInputRef} label={t('rapid.product')} compact disabled={locked}
            value={picked?.id ?? ''} placeholder={t('page.searchPlaceholder')} loading={pending}
            serverFiltered onSearchChange={setTerm}
            options={[...(picked && !term ? [picked] : []), ...options.filter(p => p.id !== picked?.id || term)].map(p => ({
              value: p.id, label: p.code + ' · ' + p.name,
              description: p.productType === 'service' ? t('rapid.service') : String(p.stockOnHand),
            }))}
            onChange={id => {
              if (!id) {
                reset();

                return;
              }

              const product = options.find(p => p.id === id);

              if (product && !pending) {
                setPicked(product);
                setRate('');
              }
            }} />
        </div>
        <Input label={t('rapid.qty')} inputMode="numeric" ref={qtyRef} disabled={!picked || locked} className="h-8"
          value={qty} onKeyDown={advance} onChange={event => setQty(event.target.value)} />
        <Input label={t('rapid.rate')} inputMode="decimal" disabled={!picked || locked} className="h-8"
          tabIndex={editRate ? 0 : -1} value={rate} placeholder={picked && preview.pricingState === 'ready' ? minorToDecimalString(suggested) : '—'}
          onKeyDown={advance} onChange={event => setRate(event.target.value)} />
        <div className="col-span-2 flex items-center justify-end gap-1 xl:col-span-1">
          <Button size="sm" variant="primary" disabled={!picked || locked || invalid || duplicate} onClick={commit}>{t('rapid.add')}</Button>
          <Button size="sm" variant="ghost" aria-label={t('rapid.discard')} disabled={!editing} onClick={reset}><X className="size-4" /></Button>
        </div>
      </div>
      {picked && (
        <p role="status" className="px-4 pb-3 text-xs text-ui-muted">
          {invalid && t('rapid.invalid')}
          {!invalid && (duplicate ? t('rapid.duplicate') : t('rapid.pending'))}
        </p>
      )}
      {cart.length > 0 && (
        <table className="w-full text-start">
          <thead><tr><th>{t('rapid.product')}</th><th>{t('rapid.qty')}</th><th>{t('rapid.rate')}</th><th className="text-end">{t('rapid.amount')}</th></tr></thead>
          <tbody>
            {cart.map((line, index) => {
              const amounts = quote.lines[index];

              return amounts && (
                <tr key={line.productId} className="border-b border-ui">
                  <td>{line.name}</td><td>{line.qty}</td>
                  <td>{formatMinor(minorStringToBigInt(amounts.unitPriceMinor), '')}</td>
                  <td className="text-end">{formatMinor(minorStringToBigInt(amounts.lineTotalMinor), '')}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
