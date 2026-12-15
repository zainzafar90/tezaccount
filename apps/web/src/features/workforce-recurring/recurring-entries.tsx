import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { useUrlParam } from '../../app/url-state';
import { Button } from '../../components/ui/button';
import { ContainerSection } from '../../components/ui/container';
import { cn } from '../../components/ui/cn';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { hasSessionPermission } from '../auth/auth.api';
import { useSessionQuery } from '../auth/auth.queries';
import { RecurringActivity } from './recurring-activity';
import { RecurringTemplatesTable } from './recurring-templates';
import type { RecurringOverviewDto } from './workforce-recurring.api';
import { useWorkforceRecurringMutations } from './workforce-recurring.queries';

interface PillTabsProps<K extends string> {
  active: K;
  tabs: readonly K[];
  labels: Record<K, string>;
  onChange: (tab: K) => void;
}

export function PillTabs<K extends string>({ active, tabs, labels, onChange }: PillTabsProps<K>) {
  return (
    <div role="tablist" className="flex items-center gap-1 overflow-x-auto py-0.5">
      {tabs.map((key) => (
        <button key={key} type="button" role="tab" aria-selected={key === active} onClick={() => onChange(key)}
          className={cn(
            'inline-flex shrink-0 cursor-pointer items-center whitespace-nowrap rounded-full border border-transparent px-2.5 py-1 text-sm font-medium outline-none transition-colors hover:text-ui-fg-base focus-visible:shadow-borders-focus',
            key === active ? 'bg-ui-bg-base text-ui-fg-base shadow-elevation-card-rest' : 'text-ui-fg-subtle',
          )}>
          {labels[key]}
        </button>
      ))}
    </div>
  );
}

interface Props {
  data: RecurringOverviewDto;
  refreshing: boolean;
  onRefresh: () => void;
}

type Run = { kind: 'single'; id: string; date: string } | { kind: 'batch'; date: string };

export function RecurringEntries({ data, refreshing, onRefresh }: Props) {
  const { t } = useTranslation(['workforce', 'common']);
  const { data: session } = useSessionQuery();
  const [view, setView] = useUrlParam('recurrence', 'due');
  const running = useRef(false);
  const [target, setTarget] = useState<Run | null>(null);
  const { runDue, updateTemplateStatus, executeTemplate } = useWorkforceRecurringMutations();
  const templates = hasSessionPermission(session, 'recurring_templates', 'view');
  const missed = hasSessionPermission(session, 'missed_recurrence', 'view');
  const run = templates && hasSessionPermission(session, 'recurring_templates', 'add');
  const batch = missed && (run || hasSessionPermission(session, 'missed_recurrence', 'add'));
  const modify = templates && hasSessionPermission(session, 'recurring_templates', 'modify');
  const pending = executeTemplate.isPending || runDue.isPending;
  const showTemplates = templates && (view === 'templates' || !missed);
  const showDue = !showTemplates && view !== 'history';
  const schedule = target?.kind === 'single' && data.templates.find(tpl =>
    tpl.id === target.id && tpl.nextRunDate === target.date && tpl.status === 'active' && target.date <= data.today);
  const available = target?.kind === 'batch' ? batch && target.date === data.today : run && schedule;

  function review(id: string) {
    const template = data.templates.find(tpl => tpl.id === id);

    if (template?.nextRunDate) {
      setTarget({ kind: 'single', id, date: template.nextRunDate });
    }
  }

  async function execute() {
    if (!target || !available || pending || running.current) {
      return;
    }

    running.current = true;

    try {
      if (target.kind === 'batch') {
        const { executedCount, failedCount } = await runDue.mutateAsync({ asOfDate: target.date });
        const result = t('activity.batchResult', { executed: executedCount, failed: failedCount });

        if (failedCount) {
          toast.warning(result);
        } else {
          toast.success(result);
        }
      } else {
        const { execution, replayed } = await executeTemplate.mutateAsync({ id: target.id, scheduledDate: target.date });
        const message = execution.status === 'draft_created' ? t('activity.draftCreated') : t('activity.posted');

        toast.success(`${replayed ? t('activity.already') : message} · ${execution.voucherNo}`);
      }
    } catch (error) {
      toast.error(apiErrorMessage(error));
      onRefresh();
    } finally {
      running.current = false;
      setTarget(null);
    }
  }

  async function toggle(id: string, status: string) {
    const next = status === 'active' ? 'paused' : 'active';

    try {
      await updateTemplateStatus.mutateAsync({ id, status: next });
      toast.success(next === 'paused' ? t('toast.schedulePaused') : t('toast.scheduleResumed'));
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }

  const views = missed ? (['due', 'history', 'templates'] as const).filter(key => key !== 'templates' || templates) : [];
  let activeView: (typeof views)[number] = showDue ? 'due' : 'history';

  if (showTemplates) {
    activeView = 'templates';
  }

  return (
    <>
      {(views.length > 0 || (batch && showDue && data.missedCount > 0)) && (
        <ContainerSection className="flex flex-wrap items-center justify-between gap-2">
          <PillTabs tabs={views} active={activeView} onChange={setView}
            labels={{ due: t('activity.title'), history: t('activity.history'), templates: t('activity.schedules') }} />
          {batch && showDue && data.missedCount > 0 && (
            <Button size="xs" disabled={refreshing || pending}
              onClick={() => setTarget({ kind: 'batch', date: data.today })}>{t('menu.runDue')}</Button>
          )}
        </ContainerSection>
      )}
      {showTemplates && (
        <RecurringTemplatesTable templates={data.templates} today={data.today} runPending={pending} togglePending={updateTemplateStatus.isPending}
          onRun={run ? review : undefined} onToggle={modify ? (id, status) => void toggle(id, status) : undefined} />
      )}
      {!showTemplates && missed && (
        <RecurringActivity data={data} history={view === 'history'} refreshing={refreshing} onRefresh={onRefresh} onRun={run ? review : undefined} />
      )}
      <SheetDialog isOpen={Boolean(target)} title={t('activity.confirm')} size="md" onClose={() => !pending && setTarget(null)}>
        <div className="space-y-4 text-sm text-ui-fg-subtle">
          {schedule && (
            <p className="wrap-anywhere">
              <strong>{schedule.name} · {schedule.nextRunDate}</strong><br />
              {schedule.processAsDraft ? t('activity.draft') : t('activity.post')}
            </p>
          )}
          {target?.kind === 'batch' && <p>{t('activity.batchNote', { date: target.date, limit: data.queueLimit })}</p>}
          {!available && <p>{t('activity.changed')}</p>}
          <div className="flex flex-wrap justify-end gap-3">
            <Button size="sm" disabled={pending} onClick={() => setTarget(null)}>{t('common:actions.cancel')}</Button>
            <Button size="sm" variant="primary" disabled={!available || pending || refreshing}
              onClick={() => void execute()}>{t('activity.proceed')}</Button>
          </div>
        </div>
      </SheetDialog>
    </>
  );
}
