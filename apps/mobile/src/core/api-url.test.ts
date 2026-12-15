import { describe, expect, it } from 'vitest';
import { resolveApiUrl } from './api-url';

describe('resolveApiUrl', () => {
  it('accepts http and https and trims the trailing slash', () => {
    expect(resolveApiUrl(' http://192.168.1.10:4001/ ')).toBe('http://192.168.1.10:4001');
    expect(resolveApiUrl('https://api.tezaccount.com')).toBe('https://api.tezaccount.com');
  });

  it('fails loudly when the address is missing or not a web address', () => {
    expect(() => resolveApiUrl('')).toThrow('EXPO_PUBLIC_API_URL');
    expect(() => resolveApiUrl(undefined)).toThrow('EXPO_PUBLIC_API_URL');
    expect(() => resolveApiUrl('javascript:alert(1)')).toThrow('EXPO_PUBLIC_API_URL');
  });
});
