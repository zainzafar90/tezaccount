import { useTranslation } from 'react-i18next';
import { formatKarachiTimestamp } from '../../app/format-date';
import { ApiHttpError } from '../../app/http-client';
import { usePageParam } from '../../app/use-page-param';
import { useUrlParam } from '../../app/url-state';
import { Button } from '../../components/ui/button';
import { ContainerSection } from '../../components/ui/container';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { Select } from '../../components/ui/select';
import type { GovernanceMemberDto } from '../governance/governance.api';
import { MemberLockLabel } from './member-lock-label';
import { useLockHistory } from './member-locks.api';

export function MemberLockHistory({ members }: { members: GovernanceMemberDto[] }) {
  const { t } = useTranslation(['settings', 'common']);
  const [policyId, setPolicyId] = useUrlParam('lockMember', '');
  const [page, setPage] = usePageParam('lockPage');
  const query = useLockHistory(policyId, page);
  const targets = new Map(members.map(m => [m.policyId, m]));
  const actors = new Map(members.map(m => [m.userId, m.name]));
  const options = [
    { value: '', label: t('locks.everyone') },
    ...members.map(m => ({ value: m.policyId, label: m.name, description: m.email })),
  ];

  function clear() {
    setPolicyId('');
    setPage(0);
  }

  if (query.error instanceof ApiHttpError && query.error.status === 403) {
    return <ContainerSection role="alert" className="text-sm text-ui-fg-subtle">{t('locks.historyRestricted')}</ContainerSection>;
  }

  return (
    <>
      <ContainerSection className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1 basis-60">
          <Select label={t('users.columns.member')} options={options} value={policyId} onChange={value => {
            setPolicyId(value);
            setPage(0);
          }} />
        </div>
        {(page > 0 || policyId) && <Button variant="ghost" size="sm" onClick={clear}>{t('common:actions.clear')}</Button>}
      </ContainerSection>
      {query.isPending && <ContainerSection className="text-sm text-ui-fg-muted">{t('users.loading')}</ContainerSection>}
      {query.isError && (
        <ContainerSection>
          <QueryErrorState title={t('locks.failed')} error={query.error} onRetry={() => void query.refetch()} />
        </ContainerSection>
      )}
      {query.data && query.data.rows.length === 0 && (
        <p className="px-6 py-10 text-center text-sm text-ui-fg-muted">{t('locks.noHistory')}</p>
      )}
      {query.data && query.data.rows.length > 0 && (
        <ol className="divide-y divide-ui-border-base">
          {query.data.rows.map(row => {
            const member = targets.get(row.policyId ?? '');
            const actor = actors.get(row.actorId ?? '') ?? t('locks.unknown');

            return (
              <li key={row.id} className="grid gap-2 px-4 py-3 text-sm wrap-anywhere sm:px-6 md:grid-cols-3">
                <div>
                  <span className="block font-medium text-ui-fg-base">{member?.name ?? t('locks.unknown')}</span>
                  <span className="block text-ui-fg-subtle">{member?.email}</span>
                </div>
                <div className="text-ui-fg-base">
                  {row.snapshot && <p className="text-ui-fg-subtle">{t('locks.snapshot')}</p>}
                  {row.before && <span className="block text-ui-fg-subtle"><MemberLockLabel lock={row.before} /> →</span>}
                  <MemberLockLabel lock={row.after} />
                </div>
                <div>
                  <span className="block text-ui-fg-base">{actor}</span>
                  <time className="block font-mono-num text-ui-fg-subtle" dateTime={row.createdAt}>
                    {formatKarachiTimestamp(row.createdAt)} PKT
                  </time>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {query.data && query.data.total > 0 && <PaginationBar flush page={page} pageSize={20} total={query.data.total} onPageChange={setPage} />}
    </>
  );
}
