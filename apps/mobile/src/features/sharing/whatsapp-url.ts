function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D+/g, '');

  if (digits.startsWith('0092')) {
    return digits.slice(2);
  }

  if (digits.startsWith('03') && digits.length === 11) {
    return `92${digits.slice(1)}`;
  }

  return digits;
}

export function whatsappReminderUrl(phone: string, customerName: string, orgName: string, amount: string): string {
  const normalized = normalizePhone(phone);
  const message = `Assalam-o-Alaikum ${customerName}, this is a gentle reminder from ${orgName} regarding your open balance of ${amount}. Thank you.`;
  const encoded = encodeURIComponent(message);

  return normalized ? `https://wa.me/${normalized}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}
