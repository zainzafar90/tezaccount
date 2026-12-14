import { stripBidiControls } from './format-currency';

function normalizePakistanPhone(raw: string | null | undefined): string {
  if (!raw) {
    return '';
  }

  const digits = raw.replace(/\D+/g, '');

  if (digits.startsWith('0092')) {
    return digits.slice(2);
  }

  if (digits.startsWith('03') && digits.length === 11) {
    return `92${digits.slice(1)}`;
  }

  if (digits.startsWith('92') && digits.length >= 11) {
    return digits;
  }

  return digits;
}

export function buildWhatsAppShareUrl(phone: string | null | undefined, message: string): string {
  const normalized = normalizePakistanPhone(phone);
  const encoded = encodeURIComponent(stripBidiControls(message));

  return normalized ? `https://wa.me/${normalized}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export interface DocShareInput {
  heading: string;
  partyName: string;
  total: string;
  phone: string | null | undefined;
}

export function buildDocShareUrl(input: DocShareInput): string {
  const message = [input.heading, input.partyName, input.total].filter(Boolean).join('\n');

  return buildWhatsAppShareUrl(input.phone, message);
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');

  anchor.href = url;
  anchor.download = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
