import { useState } from 'react';
import { useUrlParam } from '../../app/url-state';
import { useTranslation } from 'react-i18next';
import { formatKarachiTimestamp } from '../../app/format-date';
import { usePageParam } from '../../app/use-page-param';
import { Badge } from '../../components/ui/badge';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { Input } from '../../components/ui/input';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { AuditFilters, useAuditLabels } from '../governance/audit-filters';
import { ReportDateRange } from '../reports/report-date-range';
import { Table, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow } from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import { useAuditLogs } from '../governance/governance.queries';

const AUDIT_PAGE_SIZE = 50;

export function SettingsActivityPanel() {
  const { t } = useTranslation(['settings', 'reports']);
  const labels = useAuditLabels();
  const [auditUserId, setUserRaw] = useUrlParam('auser', '');
  const [entityType, setEntityTypeRaw] = useUrlParam('aentity', '');
  const [eventType, setEventTypeRaw] = useUrlParam('aevent', '');
  const [fromDate, setFromDateRaw] = useUrlParam('afrom', '');
  const [toDate, setToDateRaw] = useUrlParam('ato', '');
  const [page, setPage] = usePageParam('apage');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  function withPageReset(setter: (next: string) => void) {
    return (next: string) => {
      setter(next);
      setPage(0);
    };
  }

  const setUser = withPageReset(setUserRaw);
  const setEntityType = withPageReset(setEntityTypeRaw);
  const setEventType = withPageReset(setEventTypeRaw);
  const setFromDate = withPageReset(setFromDateRaw);
  const setToDate = withPageReset(setToDateRaw);
  const query = useAuditLogs({
    limit: AUDIT_PAGE_SIZE,
    offset: page * AUDIT_PAGE_SIZE,
    entityType: entityType || undefined,
    auditUserId: auditUserId || undefined,
    eventType: eventType || undefined,
    fromDate: fromDate || undefined,
    toDate: toDate || undefined,
  });

  const rows = query.data?.rows ?? [];
  const invalidDate = fromDate && toDate && fromDate > toDate;

  return (
    <Container>
      <ContainerHeader title={t('activity.title')} subtitle={t('activity.subtitle')} />
      <ContainerSection className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <ReportDateRange fromDate={fromDate || undefined} toDate={toDate || undefined} comparative={false} onChange={range => {
          setFromDate(range.fromDate ?? '');
          setToDate(range.toDate ?? '');
        }} />
        <Input id="audit-from" type="date" label={t('activity.fromDate')} value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
        <Input id="audit-to" type="date" label={t('activity.toDate')} value={toDate} onChange={(e) => setToDate(e.target.value)} />
        <AuditFilters values={{ auditEntityType: entityType, auditType: eventType, auditUserId }} onChange={patch => {
          if (patch.auditEntityType !== undefined) {
            setEntityType(patch.auditEntityType);
          }

          if (patch.auditType !== undefined) {
            setEventType(patch.auditType);
          }

          if (patch.auditUserId !== undefined) {
            setUser(patch.auditUserId);
          }
        }} />
      </ContainerSection>

      {invalidDate && <ContainerSection role="alert" className="text-sm text-ui-fg-error">{t('reports:runner.invalidDate')}</ContainerSection>}
      {!invalidDate && query.isError && (
        <ContainerSection role="alert" className="text-sm text-ui-fg-subtle">{t('activity.restricted')}</ContainerSection>
      )}
      {!invalidDate && !query.isError && (
        <TableContainer flush>
          <Table>
            <TableHead>
              <tr>
                <TableHeaderCell className="w-44">{t('activity.columns.dateTime')}</TableHeaderCell>
                <TableHeaderCell className="min-w-36">{t('activity.columns.user')}</TableHeaderCell>
                <TableHeaderCell className="min-w-32">{t('activity.columns.action')}</TableHeaderCell>
                <TableHeaderCell className="min-w-48">{t('activity.columns.record')}</TableHeaderCell>
                <TableHeaderCell align="end" className="w-24">{t('activity.columns.details')}</TableHeaderCell>
              </tr>
            </TableHead>
            <TableBody>
              {rows.length === 0 && (
                <TableEmptyRow colSpan={5}>{query.isPending ? t('activity.loading') : t('activity.empty')}</TableEmptyRow>
              )}
              {rows.map((row) => {
                const isOpen = expandedId === row.id;

                return (
                  <TableRow key={row.id} className="align-top">
                    <TableCell dir="ltr" className="font-mono-num whitespace-nowrap">{formatKarachiTimestamp(row.createdAt)}</TableCell>
                    <TableCell className="font-medium text-ui-fg-base">{row.actorName}</TableCell>
                    <TableCell><Badge>{labels.event(row.eventType)}</Badge></TableCell>
                    <TableCell>
                      {labels.entity(row.entityType)}
                      {isOpen && row.diffJson && (
                        <pre className="mt-2 max-w-md overflow-x-auto rounded-md bg-ui-bg-subtle p-2 font-mono-num text-xs text-ui-fg-subtle shadow-borders-base">
                          {JSON.stringify(row.diffJson, null, 2)}
                        </pre>
                      )}
                    </TableCell>
                    <TableCell align="end">
                      {row.diffJson && (
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={() => setExpandedId(isOpen ? null : row.id)}
                          className="cursor-pointer text-sm font-medium text-ui-fg-interactive hover:underline"
                        >
                          {isOpen ? t('activity.hide') : t('activity.view')}
                        </button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      <PaginationBar flush page={page} pageSize={AUDIT_PAGE_SIZE} total={query.data?.total ?? 0} onPageChange={setPage} />
    </Container>
  );
}
