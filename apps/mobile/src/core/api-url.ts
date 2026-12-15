export function resolveApiUrl(raw: unknown): string {
  const value = typeof raw === 'string' ? raw.trim() : '';

  if (!value.startsWith('http://') && !value.startsWith('https://')) {
    throw new Error('Set EXPO_PUBLIC_API_URL to the API address, for example http://192.168.1.10:4001');
  }

  return value.endsWith('/') ? value.slice(0, -1) : value;
}
