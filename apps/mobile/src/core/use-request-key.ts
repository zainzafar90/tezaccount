import { randomUUID } from 'expo-crypto';
import { useState } from 'react';

export function formRequestKeys() {
  const keys = new Map<string, string>();

  return (payload: unknown) => {
    const body = JSON.stringify(payload);
    const existing = keys.get(body);

    if (existing) {
      return existing;
    }

    const key = randomUUID();

    keys.set(body, key);

    return key;
  };
}

export function useRequestKey() {
  const [requestKey] = useState(formRequestKeys);

  return requestKey;
}
