export interface SnapshotRow {
  sku: string;
  location: string;
  basis: 'onHand' | 'available';
  quantity: string;
  record: number;
}

export interface ShopifySnapshot {
  basis: SnapshotRow['basis'];
  locations: string[];
  total: number;
  select: (location: string) => SnapshotRow[] | null;
}

type ErrorKey = 'shopify.invalid' | 'shopify.tooLarge' | 'shopify.tooMany' | 'shopify.needSku' | 'shopify.headers';

export class SnapshotError extends Error {
  constructor(readonly key: ErrorKey = 'shopify.invalid') {
    super(key);
  }
}

function ensure(ok: boolean, key?: ErrorKey): asserts ok {
  if (!ok) {
    throw new SnapshotError(key);
  }
}

export const maxSnapshotBytes = 15_000_000;
const selectedLimit = 50_000;
const metadata = new Set([
  'handle', 'title', 'sku', 'hs code', 'coo', 'bin name', 'variant packed length', 'variant packed width',
  'variant packed height', 'variant packed dimension unit',
]);

function* csvRecords(source: string) {
  let row: string[] = [];
  let start = 0;
  let quoted = false;
  let closed = false;

  for (let i = 0; i <= source.length; i++) {
    const ch = source[i] ?? '\n';

    ensure(i - start <= 16_384);

    if (quoted) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      }

      continue;
    }

    if (ch !== ',' && ch !== '\r' && ch !== '\n') {
      ensure(!closed && (ch !== '"' || i === start));

      quoted = ch === '"';
      continue;
    }

    row.push(closed ? source.slice(start + 1, i - 1).replaceAll('""', '"') : source.slice(start, i));
    closed = false;

    ensure(row.length <= 1024, 'shopify.tooMany');

    if (ch === '\r' && source[i + 1] === '\n') {
      i++;
    }

    start = i + 1;

    if (ch !== ',') {
      if (row.length > 1 || row[0]) {
        yield row;
      }

      row = [];
    }
  }

  ensure(!quoted);
}

function readColumns(row: string[]) {
  const headers = row.map(value => value.trim().toLowerCase());
  const sku = headers.indexOf('sku');
  const location = headers.indexOf('location');
  const current = headers.indexOf('on hand (current)');
  const available = headers.indexOf('available');
  const readOnly = headers.indexOf('available (not editable)');
  const quantity = current >= 0 ? current : Math.max(available, readOnly);
  const wide = new Map<string, number>();

  ensure(sku >= 0, 'shopify.needSku');

  ensure(new Set(headers).size === headers.length && !headers.includes('') && (available < 0 || readOnly < 0), 'shopify.headers');

  if (location < 0) {
    headers.forEach((key, index) => {
      ensure(quantity < 0 && !/^(on hand|incoming|committed|unavailable|available)( |$)/.test(key), 'shopify.headers');

      if (!metadata.has(key) && !/^option ?[123] (name|value)$/.test(key)) {
        wide.set(row[index] ?? '', index);
      }
    });

    ensure(wide.size > 0, 'shopify.headers');
  }

  ensure(location < 0 || quantity >= 0, 'shopify.headers');

  return { sku, location, quantity, current, wide, length: row.length };
}

function checkValue(value: string) {
  ensure(value.length <= 256 && !/[\r\n]/.test(value));
}

export function parseShopifySnapshot(bytes: Uint8Array): ShopifySnapshot {
  ensure(bytes.byteLength <= maxSnapshotBytes, 'shopify.tooLarge');

  const source = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const records = csvRecords(source);
  const header = records.next().value;

  ensure(header !== undefined && !source.includes('\0'));

  const columns = readColumns(header);
  const { wide, sku, location, quantity } = columns;
  const basis = columns.current >= 0 ? 'onHand' : 'available';
  const counts = new Map<string, number>();
  let total = 0;

  [...wide.keys()].forEach(checkValue);

  for (const row of records) {
    ensure(row.length === columns.length);

    checkValue(row[sku] ?? '');

    if (wide.size) {
      wide.forEach(index => checkValue(row[index] ?? ''));
    } else {
      const name = row[location] ?? '';

      checkValue(name);
      checkValue(row[quantity] ?? '');
      const key = name.trim() ? name : '';

      counts.set(key, (counts.get(key) ?? 0) + 1);
    }

    ensure(++total <= 250_000 && counts.size <= 1000 && wide.size <= 1000, 'shopify.tooMany');
  }

  ensure(total > 0);

  function select(name: string): SnapshotRow[] | null {
    const count = wide.size ? total : (counts.get(name) ?? 0) + (counts.get('') ?? 0);

    if (count > selectedLimit || !(wide.has(name) || counts.has(name)) || !name) {
      return null;
    }

    const rows: SnapshotRow[] = [];
    const index = wide.get(name) ?? quantity;
    const data = csvRecords(source);
    let record = 1;

    data.next();

    for (const row of data) {
      record++;
      const place = wide.size ? name : row[location] ?? '';

      if (!place.trim() || place === name) {
        rows.push({ sku: row[sku] ?? '', location: place, quantity: row[index]?.trim() ?? '', basis, record });
      }
    }

    return rows;
  }

  const locations = wide.size ? [...wide.keys()] : [...counts.keys()].filter(Boolean);

  return { basis, locations, total, select };
}
