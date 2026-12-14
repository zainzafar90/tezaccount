import { useState } from 'react';
import { History, LockKeyhole } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatKarachiTimestamp } from '../../app/format-date';
import { ApiHttpError } from '../../app/http-client';
import { usePageParam } from '../../app/use-page-param';
import { useUrlParam } from '../../app/url-state';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { Input } from '../../components/ui/input';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { Select } from '../../components/ui/select';
import { useSessionQuery } from '../auth/auth.queries';
import type { GovernanceMemberDto } from '../governance/governance.api';
import { useGovernanceOverview } from '../governance/governance.queries';
import { MemberLockEditor } from './member-lock-editor';
import { MemberLockLabel } from './member-access-sections';
import { useLockHistory } from './settings.api';

export function MemberLocksPanel() {
  const { t } = useTranslation('settings');
  const { data: session } = useSessionQuery();

  if (!(session?.isOrgAdmin ?? session?.actorRole === 'owner')) {
    return (
      <Container>
        <ContainerSection role="alert" className="text-sm text-ui-fg-subtle">{t('locks.restricted')}</ContainerSection>
      </Container>
    );
  }

  return <LockWorkspace />;
}

function LockWorkspace() {
  const { t } = useTranslation(['settings', 'common']);
  const overview = useGovernanceOverview();
  const [view, setView] = useUrlParam('lockView', '');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<GovernanceMemberDto[]>([]);
  const [editing, setEditing] = useState(false);
  const history = view === 'history';
  const term = search.toLowerCase().trim();
  const matches = overview.data?.members.filter(m => m.status === 'active' &&
    [m.name, m.email, m.roleName].some(s => s.toLowerCase().includes(term))) ?? [];

  function toggle(member: GovernanceMemberDto, checked: boolean) {
    setSelected(prev => checked ? [...prev, member] : prev.filter(m => m.policyId !== member.policyId));
  }

  if (overview.isPending) {
    return <PageSkeleton variant="table" label={t('users.loading')} />;
  }

  if (overview.isError) {
    return <QueryErrorState title={t('users.restricted')} error={overview.error} onRetry={() => void overview.refetch()} />;
  }

  return (
    <Container>
      <ContainerHeader
        title={history ? t('locks.history') : t('hub.tabs.lockDates')}
        subtitle={history ? undefined : t('locks.description')}
        actions={
          <Button size="sm" onClick={() => setView(history ? '' : 'history')}>
            {history ? <LockKeyhole className="size-4" /> : <History className="size-4" />}
            {history ? t('hub.tabs.lockDates') : t('locks.history')}
          </Button>
        }
      />
      {history ? <MemberLockHistory members={overview.data.members} /> : (
        <>
          <ContainerSection className="flex flex-wrap items-center gap-2">
            <div className="min-w-0 flex-1 basis-48">
              <Input type="search" aria-label={t('locks.search')} placeholder={t('locks.search')}
                value={search} onChange={e => setSearch(e.target.value)} />
            </div>
            {!!selected.length && <Button variant="ghost" size="sm" onClick={() => setSelected([])}>{t('common:actions.clear')}</Button>}
            <Button size="sm" variant="primary" disabled={!selected.length} onClick={() => setEditing(true)}>
              {t('locks.edit', { count: selected.length })}
            </Button>
          </ContainerSection>
          {matches.length === 0 && <p className="px-6 py-10 text-center text-sm text-ui-fg-muted">{t('locks.empty')}</p>}
          {matches.length > 0 && (
            <div className="max-h-[60dvh] divide-y divide-ui-border-base overflow-y-auto rounded-b-lg">
              {matches.map(m => {
                const checked = selected.some(row => row.policyId === m.policyId);

                return (
                  <label key={m.policyId} className="flex cursor-pointer items-center gap-3 px-4 py-3 transition-colors hover:bg-ui-bg-base-hover has-checked:bg-ui-bg-highlight sm:px-6">
                    <input type="checkbox" checked={checked} disabled={!checked && selected.length >= 250}
                      onChange={e => toggle(m, e.target.checked)} className="size-4 shrink-0 accent-emerald-600" />
                    <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm wrap-anywhere">
                      <span className="min-w-0">
                        <span className="block font-medium text-ui-fg-base">{m.name}</span>
                        <span className="block text-ui-fg-subtle">{m.email} · {m.roleName}</span>
                      </span>
                      <span className="text-ui-fg-base"><MemberLockLabel lock={m} /></span>
                    </span>
                  </label>
                );
              })}
            </div>
          )}
          {selected.length >= 250 && <p role="status" className="px-6 py-3 text-sm text-ui-fg-subtle">{t('locks.limit')}</p>}
          {editing && <MemberLockEditor members={selected} onClose={clear => {
            setEditing(false);

            if (clear) {
              setSelected([]);
            }
          }} />}
        </>
      )}
    </Container>
  );
}

function MemberLockHistory({ members }: { members: GovernanceMemberDto[] }) {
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
