import { Play, Star } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge } from '../../components/ui/badge';
import { IconButton } from '../../components/ui/icon-button';
import { useReportLabels } from './report-labels';
import type { ReportEngineItem } from './reports.types';

export interface ReportsFavouritesGridProps {
  favouriteKeys: string[];
  engines: ReportEngineItem[];
  onRun: (engine: ReportEngineItem, preset: string) => void;
  onToggleStar: (reportKey: string) => void;
}

interface FavouriteItem {
  key: string;
  engine: ReportEngineItem;
  preset: string;
}

function resolveFavourites(favouriteKeys: string[], engines: ReportEngineItem[]): FavouriteItem[] {
  const byId = new Map(engines.map((e) => [e.id, e]));

  return favouriteKeys
    .map((key) => {
      const idx = key.indexOf(':');
      const engineId = idx > 0 ? key.slice(0, idx) : key;
      const preset = idx > 0 ? key.slice(idx + 1) : '';
      const engine = byId.get(engineId);

      return engine ? { key, engine, preset: preset || engine.samplePresets[0] || engine.name } : null;
    })
    .filter((v): v is FavouriteItem => v !== null);
}

export function ReportsFavouritesGrid({ favouriteKeys, engines, onRun, onToggleStar }: ReportsFavouritesGridProps) {
  const { t } = useTranslation('reports');
  const labels = useReportLabels();
  const items = resolveFavourites(favouriteKeys, engines);

  if (items.length === 0) {
    return <p className="px-6 py-10 text-center text-sm text-ui-fg-muted">{t('favourites.empty')}</p>;
  }

  return (
    <ul className="divide-y divide-ui-border-base">
      {items.map((item, idx) => {
        const presetLabel = labels.presetLabel(item.engine.id, item.preset);

        return (
          <li key={item.key} className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-ui-bg-base-hover sm:px-6">
            <button
              type="button"
              disabled={!item.engine.entitled}
              onClick={() => onRun(item.engine, item.preset)}
              className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-md text-start outline-none focus-visible:shadow-borders-focus disabled:cursor-not-allowed"
            >
              <span className="font-mono-num flex size-6 shrink-0 items-center justify-center rounded-md bg-ui-tag-neutral-bg text-xs font-medium text-ui-fg-subtle">
                {idx + 1}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-ui-fg-base">{presetLabel}</span>
                <span className="block truncate text-sm text-ui-fg-subtle">
                  {item.engine.entitled ? labels.engineName(item.engine) : t('engineRow.requires', { plan: labels.planLabel(item.engine.planRequired) })}
                </span>
              </span>
            </button>

            <div className="flex shrink-0 items-center gap-1.5">
              {item.engine.supportsCashBasis && (
                <Badge color="sky" className="hidden sm:inline-flex">{t('favourites.accrualCash')}</Badge>
              )}
              <IconButton
                variant="transparent"
                size="xs"
                onClick={() => onToggleStar(item.key)}
                aria-label={t('favourites.remove', { preset: presetLabel })}
              >
                <Star className="fill-amber-400 text-amber-500" />
              </IconButton>
              <IconButton
                size="xs"
                disabled={!item.engine.entitled}
                onClick={() => onRun(item.engine, item.preset)}
                aria-label={t('favourites.run', { preset: presetLabel })}
              >
                <Play />
              </IconButton>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
