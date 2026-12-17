import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { ChevronDown, FilePlus2, Layers, Receipt, RotateCcw } from 'lucide-react';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency, isolateLtr } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import type { NavigateFn } from '../../app/nav-items';
import type { NavActionValue } from '../../app/nav-params';
import { useReviewMode } from '../../app/review-mode';
import { useUrlParam } from '../../app/url-state';
import { Button, buttonClasses } from '../../components/ui/button';
import { cn } from '../../components/ui/cn';
import { Container, ContainerHeader } from '../../components/ui/container';
import { FLYOUT_MOTION, FLYOUT_OPTION, FLYOUT_PANEL } from '../../components/ui/field-styles';
import { hasSessionPermission } from '../auth/auth.api';
import { useSessionQuery } from '../auth/auth.queries';
import { useSmartSettings } from '../settings/smart-settings.queries';
import type { PrintTemplateKind } from './invoice-print-modal';
import { SalesInvoicesDrawers, SalesRegisterPanel, useSalesInvoicesDrawers } from './sales-invoices-drawers';
import { useSalesRegister } from './sales-register.queries';
import { useSalesRegisterFilters } from './use-sales-register-filters';
import { ViewTabs } from './view-tabs';
import { useClaimListParams, WarrantyClaimsPanel } from './warranty-claims/warranty-claims-panel';

export interface SalesInvoicesPageProps {
  onNavigate: NavigateFn;
  returnsMode?: boolean;
  initialAction?: NavActionValue;
  actionSeq?: number;
  onConsumeAction?: () => void;
}

type ReturnsView = 'credits' | 'claims';

interface SalesInvoicesHeaderActionsProps {
  returnsMode?: boolean;
  onNavigate: NavigateFn;
  onOpenBatch: () => void;
  onOpenQuickReturn: () => void;
}

function SalesInvoicesHeaderActions({ returnsMode, onNavigate, onOpenBatch, onOpenQuickReturn }: SalesInvoicesHeaderActionsProps) {
  const { t } = useTranslation('sales');
  const createItems = [
    { label: t('invoices.menu.newInvoice'), onClick: () => onNavigate('new-invoice') },
    { label: t('invoices.menu.batchInvoices'), onClick: onOpenBatch },
    { label: t('invoices.menu.quoteOrder'), onClick: () => onNavigate('sales-quotation-workbench') },
  ];

  return (
    <>
      <Button size="sm" variant={returnsMode ? 'primary' : 'outline'} onClick={onOpenQuickReturn}>
        <RotateCcw className="size-3.5" /> {t('invoices.returnClaim')}
      </Button>
      {!returnsMode && (
        <Button size="sm" onClick={onOpenBatch}>
          <Layers className="size-3.5" /> {t('invoices.batchInvoices')}
        </Button>
      )}
      <Button size="sm" onClick={() => onNavigate('record-receipt')}>
        <Receipt className="size-3.5" /> {t('invoices.recordReceipt')}
      </Button>
      <Menu>
        <MenuButton className={buttonClasses(returnsMode ? 'outline' : 'primary', 'sm')}>
          <FilePlus2 className="size-3.5" />
          <span>{t('invoices.createNew')}</span>
          <ChevronDown className="size-3.5" />
        </MenuButton>
        <MenuItems transition anchor={{ to: 'bottom end', gap: 4, padding: 12 }} className={cn('z-[70] min-w-48', FLYOUT_PANEL, FLYOUT_MOTION)}>
          {createItems.map((item) => (
            <MenuItem key={item.label}>
              <button type="button" onClick={item.onClick} className={cn('w-full text-start', FLYOUT_OPTION)}>
                {item.label}
              </button>
            </MenuItem>
          ))}
        </MenuItems>
      </Menu>
    </>
  );
}

export function SalesInvoicesPage({ onNavigate, returnsMode = false, initialAction, actionSeq, onConsumeAction }: SalesInvoicesPageProps) {
  const { currencyPrefix } = useLocale();
  const review = useReviewMode();
  const { t } = useTranslation(['sales', 'common']);
  const { data: session } = useSessionQuery();
  const [rawView, setView] = useUrlParam('view', 'credits');
  const filters = useSalesRegisterFilters(returnsMode ? 'returns' : 'invoices');
  const drawers = useSalesInvoicesDrawers();
  const { focusClaim } = useClaimListParams();
  const { setQuickReturn } = drawers;

  const canViewReturns = !returnsMode || !session || hasSessionPermission(session, 'sales_credits', 'view');
  const canViewClaims = returnsMode && (!session || hasSessionPermission(session, 'customer_claims', 'view'));
  const view: ReturnsView = canViewClaims && (rawView === 'claims' || !canViewReturns) ? 'claims' : 'credits';
  const regQuery = useSalesRegister({ ...filters.params, slim: true }, canViewReturns && view === 'credits');
  const smartQuery = useSmartSettings();
  const defaultTpl = (smartQuery.data?.preferences.defaultInvoiceTemplate ?? 'mini') as PrintTemplateKind;
  const totalInvoices = regQuery.data?.totalInvoices ?? 0;
  const unpaid = isolateLtr(formatDisplayCurrency(regQuery.data?.totalOpen ?? 0, currencyPrefix));

  useEffect(() => {
    if (initialAction === 'credit') {
      setQuickReturn({});
      onConsumeAction?.();
    }
  }, [initialAction, actionSeq, onConsumeAction, setQuickReturn]);

  function handlePostedClaim(claimId: string) {
    if (!canViewClaims) {
      return;
    }

    setView('claims');
    focusClaim(claimId);
  }

  return (
    <>
      <Container>
        <ContainerHeader
          level="h1"
          title={returnsMode ? t('returnsPage.title') : t('invoices.title')}
          subtitle={returnsMode ? t('returnsPage.subtitle') : t('invoices.subtitle', { count: totalInvoices, total: totalInvoices.toLocaleString(), unpaid })}
          actions={!review && (
            <SalesInvoicesHeaderActions
              returnsMode={returnsMode}
              onNavigate={onNavigate}
              onOpenBatch={() => drawers.setBatchOpen(true)}
              onOpenQuickReturn={() => setQuickReturn({})}
            />
          )}
        />
        {returnsMode && (canViewReturns || canViewClaims) && (
          <div className="px-4 sm:px-6">
            <ViewTabs<ReturnsView>
              variant="underline"
              label={t('returnsPage.viewLabel')}
              value={view}
              options={[
                ...(canViewReturns ? [{ value: 'credits' as const, label: t('returnsPage.views.credits') }] : []),
                ...(canViewClaims ? [{ value: 'claims' as const, label: t('returnsPage.views.claims') }] : []),
              ]}
              onChange={setView}
            />
          </div>
        )}
        {view === 'claims' ? (
          <WarrantyClaimsPanel onNavigate={onNavigate} />
        ) : (
          <SalesRegisterPanel
            returnsMode={returnsMode}
            filters={filters}
            query={regQuery}
            currencyPrefix={currencyPrefix}
            defaultTpl={defaultTpl}
            drawers={drawers}
            onDuplicate={(invoiceId) => onNavigate('new-invoice', { invoiceId })}
          />
        )}
      </Container>
      <SalesInvoicesDrawers
        drawers={drawers}
        defaultTpl={defaultTpl}
        currencyPrefix={currencyPrefix}
        onDuplicate={(invoiceId) => onNavigate('new-invoice', { invoiceId })}
        onPostedClaim={returnsMode ? handlePostedClaim : undefined}
        onViewClaim={!returnsMode && (!session || hasSessionPermission(session, 'customer_claims', 'view'))
          ? (claimNumber) => onNavigate('sales-returns', { view: 'claims', highlight: claimNumber })
          : undefined}
      />
    </>
  );
}
