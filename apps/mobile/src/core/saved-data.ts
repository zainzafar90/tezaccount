import { isAccessFailure } from './api-error';

export function savedData<T>(data: T | undefined, error: unknown): T | undefined {
  return isAccessFailure(error) ? undefined : data;
}
