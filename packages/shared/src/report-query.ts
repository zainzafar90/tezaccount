import { ANALYTICAL_PRESETS } from './analytical-presets.js';
import { REPORT_ENGINE_CATALOG } from './report-registry.js';

export type ReportCategory =
  | 'management' | 'sales' | 'purchases' | 'cash_bank' | 'inventory' | 'taxation'
  | 'projects' | 'manufacturing' | 'fixed_assets' | 'analytical' | 'business_units' | 'governance';

export type ReportPlanTier = 'starter' | 'prime' | 'advanced_plus' | 'executive' | 'addon_analytical';

export interface ReportPresetDefinition {
  label: string;
  variant: string;
}

export interface ReportEngineDefinition {
  id: string;
  name: string;
  category: ReportCategory;
  presetCount: number;
  planRequired: ReportPlanTier;
  supportsCashBasis?: boolean;
  partyScope?: 'customer' | 'supplier' | 'both';
  description: string;
  presets: ReportPresetDefinition[];
  samplePresets: string[];
}

type CatalogEntry = typeof REPORT_ENGINE_CATALOG[number];

function buildEngine(entry: CatalogEntry): ReportEngineDefinition {
  const [[id, name, category, planRequired], description, rows] = entry;
  const flags = entry[3] ?? {};
  const resolved = id === 'analytical_crosstab'
    ? ANALYTICAL_PRESETS.map(({ label, variant }): readonly [string, string] => [label, variant])
    : rows;
  const presets = resolved.map(([label, variant]) => ({ label, variant }));

  return {
    id, name, category, planRequired, ...flags, description,
    presets, presetCount: presets.length, samplePresets: resolved.map(([label]) => label),
  };
}

export const REPORT_ENGINES: ReportEngineDefinition[] = REPORT_ENGINE_CATALOG.map(buildEngine);

export const TOTAL_REPORT_PRESETS = REPORT_ENGINES.reduce((acc, r) => acc + r.presetCount, 0);

const LEGACY_PRESETS = new Map([
  ['inventory_valuation:inventory valuation', 'stock_valuation'],
  ['sales_register:sales invoice list', 'sales_by_date'],
  ['tax_compliance:annexure j — finished products stock statement (iris)', 'iris_j'],
]);

export function resolveReportVariant(engineId: string, presetName?: string): string {
  const engine = REPORT_ENGINES.find((e) => e.id === engineId);

  if (!engine || engine.presets.length === 0) {
    return 'default';
  }

  if (!presetName) {
    return engine.presets[0]?.variant ?? 'default';
  }

  const key = presetName.trim().toLowerCase();
  const match = engine.presets.find((p) => p.label.toLowerCase() === key || p.variant === key);

  return match?.variant ?? LEGACY_PRESETS.get(engineId + ':' + key) ?? 'default';
}

export type ReportSort = { key: string; direction: 'asc' | 'desc' };

const compareReportText = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

export function sortReportRows<T extends Record<string, string | number | null>>(rows: T[], sort?: ReportSort) {
  if (!sort) {
    return rows;
  }

  const direction = sort.direction === 'asc' ? 1 : -1;

  const compare = (a: T, b: T) => {
    const x = a[sort.key];
    const y = b[sort.key];

    if (typeof x === 'number' && typeof y === 'number') {
      return direction * (x - y);
    }

    return direction * compareReportText.compare(String(x ?? ''), String(y ?? ''));
  };

  if (typeof rows[0]?.groupTotal !== 'number') {
    return [...rows].sort(compare);
  }

  const groups: [T, ...T[]][] = [];

  for (const row of rows) {
    const last = groups.at(-1);

    if (last && row.groupTotal === null) {
      last.push(row);
    } else {
      groups.push([row]);
    }
  }

  if (['groupLabel', 'groupTotal', 'pdcIn', 'pdcOut'].includes(sort.key)) {
    return groups.sort(([a], [b]) => compare(a, b)).flat();
  }

  return groups.flatMap((group) => {
    const { groupTotal, pdcIn, pdcOut } = group[0];

    return group.sort(compare).map((row, index) => ({
      ...row, groupTotal: index === 0 ? groupTotal : null,
      ...pdcIn === undefined ? {} : { pdcIn: index === 0 ? pdcIn : null },
      ...pdcOut === undefined ? {} : { pdcOut: index === 0 ? pdcOut : null },
    }));
  });
}
