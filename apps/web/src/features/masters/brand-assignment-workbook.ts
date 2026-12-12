import { unzipSync } from 'fflate';

function parseSheet(bytes: Uint8Array) {
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);

  if (/<!DOCTYPE|<!ENTITY/i.test(text)) {
    throw new Error('Unsupported XML');
  }

  const document = new DOMParser().parseFromString(text, 'application/xml');

  if (document.querySelector('parsererror')) {
    throw new Error('Invalid XML');
  }

  return document;
}

export async function readAssignmentCodes(file: File) {
  if (file.size > 3_000_000) {
    throw new Error('Workbook too large');
  }

  const shared = 'xl/sharedStrings.xml';
  const sheet = 'xl/worksheets/sheet1.xml';
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: entry => (entry.name === shared || entry.name === sheet) && entry.originalSize <= 6_000_000,
  });
  const strings = files[shared] ? Array.from(parseSheet(files[shared]).getElementsByTagNameNS('*', 'si'), e => e.textContent?.trim()) : [];
  const content = files[sheet];

  if (!content) {
    throw new Error('Missing worksheet');
  }

  const rows = parseSheet(content).getElementsByTagNameNS('*', 'row');
  const codes: string[] = [];

  for (const row of Array.from(rows)) {
    const first = row.getElementsByTagNameNS('*', 'c')[0];

    if (!first || !first.textContent?.trim()) {
      continue;
    }

    if (!/^A\d+$/.test(first.getAttribute('r') ?? '') || row.getAttribute('hidden') === '1' || first.getElementsByTagNameNS('*', 'f').length) {
      throw new Error('Expected visible Product codes in column A');
    }

    const type = first.getAttribute('t');

    if (type !== 's' && type !== 'inlineStr') {
      throw new Error('Expected text values');
    }

    const code = type === 's' ? strings[Number(first.textContent)] : first.textContent.trim();

    if (!code || /[\t\r\n]/.test(code)) {
      throw new Error('Invalid Product code');
    }

    codes.push(code);
  }

  if (codes.shift() !== 'Product Code' || !codes.length || codes.length > 5000) {
    throw new Error('Invalid column or row count');
  }

  return codes;
}
