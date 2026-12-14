import { formatMinor, minorStringToBigInt } from '@tezaccount/shared';
import { BookUser, PackageSearch } from 'lucide-react';
import { useCallback, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { DateText } from '../../../components/ui/date-text';
import { RowActionMenu } from '../../../components/ui/row-action-menu';
import { StatusBadge } from '../../../components/ui/status-badge';
import {
  Table, TableActionsCell, TableActionsHeaderCell, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow,
} from '../../../components/ui/table';
import { hasAnySessionPermission } from '../../auth/auth.api';
import { useSessionQuery } from '../../auth/auth.queries';
import { claimResolutionKey } from '../../khata/claim-resolution-key';
import { useSmartSettings } from '../../settings/smart-settings.queries';
import { buildNavUrl, type NavigateFn } from '../../../app/nav-params';
import type { ClaimListItem } from './claims-list.api';

function customerLedgerUrl(customerId: string): string {
  return buildNavUrl('khata', { party: customerId });
}

function isPlainLeftClick(event: MouseEvent): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

export interface WarrantyClaimsTableProps {
  rows: ClaimListItem[];
  highlightId: string;
  currencyPrefix: string;
  baseDigits?: number;
  emptyLabel: string;
  onNavigate: NavigateFn;
}

const COLUMN_COUNT = 9;

function CustomerLink({ customer, onNavigate }: { customer: NonNullable<ClaimListItem['customer']>; onNavigate: NavigateFn }) {
  const href = customerLedgerUrl(customer.id);

  return (
    <a
      href={href}
      title={customer.accountNo}
      className="inline-block max-w-[160px] truncate align-middle font-medium text-ui-fg-interactive hover:underline"
      onClick={(event) => {
        if (isPlainLeftClick(event)) {
          event.preventDefault();
          onNavigate('khata', { party: customer.id });
        }
      }}
    >
      {customer.name}
    </a>
  );
}

export function WarrantyClaimsTable({ rows, highlightId, currencyPrefix, baseDigits = 2, emptyLabel, onNavigate }: WarrantyClaimsTableProps) {
  const { t } = useTranslation(['sales', 'common']);
  const { t: tLedger } = useTranslation('ledger');
  const session = useSessionQuery().data;
  const smartQuery = useSmartSettings();
  const canViewKhata = !session || hasAnySessionPermission(session, ['sales_invoices', 'tranche_receipts', 'combined_statements']);
  const canViewWarranty = smartQuery.data?.modules.warranty !== false
    && (!session || hasAnySessionPermission(session, ['customer_claims', 'shelf_alerts', 'quarantine_stock', 'supplier_rma']));
  const scrollIntoView = useCallback((node: HTMLElement | null) => {
    node?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
  }, []);

  return (
    <Table>
      <TableHead>
        <tr>
          <TableHeaderCell>{t('warrantyClaims.columns.claim')}</TableHeaderCell>
          <TableHeaderCell>{t('common:fields.customer')}</TableHeaderCell>
          <TableHeaderCell>{t('warrantyClaims.columns.invoice')}</TableHeaderCell>
          <TableHeaderCell>{t('common:fields.product')}</TableHeaderCell>
          <TableHeaderCell align="end">{t('warrantyClaims.columns.qty')}</TableHeaderCell>
          <TableHeaderCell>{t('warrantyClaims.columns.resolution')}</TableHeaderCell>
          <TableHeaderCell align="end">{t('warrantyClaims.columns.approved')}</TableHeaderCell>
          <TableHeaderCell>{t('common:fields.status')}</TableHeaderCell>
          <TableActionsHeaderCell />
        </tr>
      </TableHead>
      <TableBody>
        {rows.length === 0 && <TableEmptyRow colSpan={COLUMN_COUNT}>{emptyLabel}</TableEmptyRow>}
        {rows.map((claim) => {
          const highlighted = claim.id === highlightId || claim.claimNumber === highlightId;
          const { customer } = claim;

          return (
            <TableRow key={claim.id} isSelected={highlighted}>
              <TableCell>
                <p ref={highlighted ? scrollIntoView : undefined} className="font-mono-num font-medium text-ui-fg-base">{claim.claimNumber}</p>
                <p className="text-xs text-ui-fg-muted"><DateText value={claim.claimDate} /></p>
              </TableCell>
              <TableCell>{customer && canViewKhata ? <CustomerLink customer={customer} onNavigate={onNavigate} /> : (customer?.name ?? '—')}</TableCell>
              <TableCell className="font-mono-num">{claim.invoice?.number ?? '—'}</TableCell>
              <TableCell>
                <span title={claim.product.code} className="inline-block max-w-[160px] truncate align-middle text-ui-fg-base">{claim.product.name}</span>
              </TableCell>
              <TableCell isNumeric>{claim.qty.toLocaleString()}</TableCell>
              <TableCell>{tLedger(claimResolutionKey(claim.resolution))}</TableCell>
              <TableCell isNumeric>
                <span dir="ltr" className="font-mono-num text-ui-fg-base">
                  {formatMinor(minorStringToBigInt(claim.approvedAmountMinor), currencyPrefix, baseDigits)}
                </span>
              </TableCell>
              <TableCell><StatusBadge status={claim.status} /></TableCell>
              <TableActionsCell>
                <RowActionMenu
                  groups={[
                    [
                      customer && canViewKhata && { label: t('warrantyClaims.actions.openLedger'), icon: <BookUser />, onClick: () => onNavigate('khata', { party: customer.id }) },
                      claim.supplierRma.exists && canViewWarranty && { label: t('warrantyClaims.actions.viewRma'), icon: <PackageSearch />, onClick: () => onNavigate('warranty', { cq: claim.claimNumber }) },
                    ],
                  ]}
                />
              </TableActionsCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
