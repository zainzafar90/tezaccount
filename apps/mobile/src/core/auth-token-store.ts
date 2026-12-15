import * as SecureStore from 'expo-secure-store';

const TOKEN_KEY = 'tezaccount.session-token';

let cached: string | null | undefined;

export async function readSessionToken(): Promise<string | null> {
  if (cached === undefined) {
    cached = await SecureStore.getItemAsync(TOKEN_KEY);
  }

  return cached;
}

export async function saveSessionToken(token: string): Promise<void> {
  await SecureStore.setItemAsync(TOKEN_KEY, token);
  cached = token;
}

export async function clearSessionToken(): Promise<void> {
  cached = null;
  await SecureStore.deleteItemAsync(TOKEN_KEY);
}
