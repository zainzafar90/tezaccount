const statusLabels: Record<string, string> = {
  draft: 'Draft',
  pending_approval: 'Awaiting approval',
  approved: 'Open',
  partially_paid: 'Partly paid',
  paid: 'Paid',
  overdue: 'Overdue',
  voided: 'Voided',
  posted: 'Posted',
};

const paymentModeLabels: Record<string, string> = {
  cash: 'Cash',
  bank_transfer: 'Bank transfer',
  cheque: 'Cheque',
  pdc: 'Post-dated cheque',
  card: 'Card',
  online_wallet: 'Online wallet',
  contra: 'Contra',
};

function sentenceCase(value: string): string {
  const words = value.replaceAll('_', ' ').trim();

  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function documentStatusLabel(status: string): string {
  return statusLabels[status] ?? sentenceCase(status);
}

export function paymentModeLabel(mode: string): string {
  return paymentModeLabels[mode] ?? sentenceCase(mode);
}
