import { useMemo, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { formatDisplayCurrency, isolateLtr } from '../../app/format-currency';
import { useDebouncedValue } from '../../app/use-debounced-value';
import { Button } from '../../components/ui/button';
import { Combobox, type ComboboxOption } from '../../components/ui/combobox';
import { Input } from '../../components/ui/input';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { useOffsetSalesCreditMutation, useSalesRegister } from './sales-register.queries';

export interface CreditOffsetTarget {
  creditId: string;
  creditNumber: string;
  customerId: string;
  customerName: string;
  availableCredit: number;
  defaultDate: string;
}

interface OffsetInvoiceOption {
  id: string;
  invoiceNumber: string;
  balanceDue: number;
}

const OFFSET_PAGE_LIMIT = 50;

export function CreditOffsetDrawer({
  target,
  currencyPrefix,
  onClose,
}: {
  target: CreditOffsetTarget | null;
  currencyPrefix: string;
  onClose: () => void;
}) {
  const { t } = useTranslation(['sales', 'common']);
  const [searchText, setSearchText] = useState('');
  const [selectedInvoice, setSelectedInvoice] = useState<OffsetInvoiceOption | null>(null);
  const [offsetDate, setOffsetDate] = useState(target?.defaultDate ?? '');
  const [amountMajor, setAmountMajor] = useState('');
  const debounced = useDebouncedValue(searchText, 160);
  const term = searchText.trim();
  const debouncedTerm = debounced.trim();
  const offsetMut = useOffsetSalesCreditMutation();
  const idemKeyRef = useRef(crypto.randomUUID());

  const query = useSalesRegister(
    {
      customerId: target?.customerId,
      docType: 'SI',
      statusFilter: 'open',
      slim: true,
      limit: OFFSET_PAGE_LIMIT,
      q: debouncedTerm || undefined,
    },
    Boolean(target)
  );

  const invoices = useMemo<OffsetInvoiceOption[]>(() => {
    if (!target) {
      return [];
    }

    return (query.data?.invoices ?? [])
      .filter((row) => row.customerId === target.customerId)
      .map((row) => ({ id: row.id, invoiceNumber: row.invoiceNumber, balanceDue: row.balanceDue }));
  }, [query.data, target]);

  const activeInvoiceId = selectedInvoice?.id ?? invoices[0]?.id ?? '';
  const pending = term !== debouncedTerm || query.isFetching;
  const noOpenInvoices = !term && !query.isPending && invoices.length === 0 && !selectedInvoice;

  const { options, invoiceById } = useMemo(() => {
    const byId = new Map<string, OffsetInvoiceOption>(invoices.map((inv) => [inv.id, inv]));

    if (selectedInvoice && !byId.has(selectedInvoice.id)) {
      byId.set(selectedInvoice.id, selectedInvoice);
    }

    const toOption = (inv: OffsetInvoiceOption): ComboboxOption => ({
      value: inv.id,
      label: t('allocate.invoiceOption', {
        number: inv.invoiceNumber,
        balance: formatDisplayCurrency(inv.balanceDue, currencyPrefix),
      }),
    });
    const list = invoices.map(toOption);

    if (selectedInvoice && !term && !invoices.some((inv) => inv.id === selectedInvoice.id)) {
      list.unshift(toOption(selectedInvoice));
    }

    return { options: list, invoiceById: byId };
  }, [invoices, selectedInvoice, term, t, currencyPrefix]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();

    if (!target || !activeInvoiceId) {
      return;
    }

    try {
      const res = await offsetMut.mutateAsync({
        creditId: target.creditId,
        payload: {
          offsetDate: offsetDate || target.defaultDate,
          targetInvoiceId: activeInvoiceId,
          amountMajor: amountMajor.trim() || undefined,
          idempotencyKey: idemKeyRef.current,
        },
      });

      idemKeyRef.current = crypto.randomUUID();
      toast.success(t('allocate.toast.creditApplied', { amount: isolateLtr(formatDisplayCurrency(res.offset.appliedAmount, currencyPrefix)) }));
      onClose();
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  return (
    <SheetDialog
      isOpen={Boolean(target)}
      title={target ? t('allocate.creditTitleWithNo', { creditNumber: target.creditNumber }) : t('allocate.creditTitle')}
      subtitle={target ? t('allocate.creditSubtitle', { customer: target.customerName, amount: isolateLtr(formatDisplayCurrency(target.availableCredit, currencyPrefix)) }) : undefined}
      size="md"
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {noOpenInvoices ? (
          <p className="text-xs text-ui-fg-muted">{t('allocate.noOpenInvoices')}</p>
        ) : (
          <>
            <Combobox
              label={t('allocate.targetInvoice')}
              placeholder={t('allocate.searchInvoice')}
              value={activeInvoiceId}
              options={options}
              totalCount={pending ? undefined : query.data?.totalInvoices}
              loading={pending}
              serverFiltered
              onSearchChange={setSearchText}
              onChange={(nextId) => setSelectedInvoice(invoiceById.get(nextId) ?? null)}
            />
            <div className="grid grid-cols-2 gap-3">
              <Input type="date" label={t('allocate.offsetDate')} value={offsetDate} onChange={(e) => setOffsetDate(e.target.value)} required />
              <Input label={t('allocate.amountBlankMax')} value={amountMajor} onChange={(e) => setAmountMajor(e.target.value)} placeholder={t('allocate.autoMax')} isMono />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={onClose}>{t('common:actions.cancel')}</Button>
              <Button type="submit" disabled={offsetMut.isPending || !activeInvoiceId}>
                {offsetMut.isPending ? t('allocate.applying') : t('allocate.applyCredit')}
              </Button>
            </div>
          </>
        )}
      </form>
    </SheetDialog>
  );
}
