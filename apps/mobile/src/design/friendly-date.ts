import { businessDate } from '../core/business-date';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function dayBefore(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, (day ?? 1) - 1));

  return date.toISOString().slice(0, 10);
}

export function friendlyDate(iso: string, today = businessDate()): string {
  const match = ISO_DATE.exec(iso);

  if (!match) {
    return iso;
  }

  if (iso === today) {
    return 'Today';
  }

  if (iso === dayBefore(today)) {
    return 'Yesterday';
  }

  const [, year, month, day] = match;
  const label = `${Number(day)} ${MONTHS[Number(month) - 1] ?? month}`;

  return year === today.slice(0, 4) ? label : `${label} ${year}`;
}
