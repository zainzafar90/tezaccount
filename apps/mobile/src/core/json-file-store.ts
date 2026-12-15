import { File, Paths } from 'expo-file-system';
import type { z } from 'zod';

export type StoredRead<T> =
  | { status: 'missing' }
  | { status: 'ok'; value: T }
  | { status: 'corrupt'; backupName: string };

function fileFor(name: string): File {
  return new File(Paths.document, name);
}

function backUpCorrupt(file: File, name: string): StoredRead<never> {
  const backupName = `${name}.corrupt-${Date.now()}`;

  file.moveSync(fileFor(backupName), { overwrite: true });

  return { status: 'corrupt', backupName };
}

export function readJsonFile<T>(name: string, schema: z.ZodType<T>): StoredRead<T> {
  const file = fileFor(name);

  if (!file.exists) {
    return { status: 'missing' };
  }

  let value: unknown;

  try {
    value = JSON.parse(file.textSync());
  } catch {
    return backUpCorrupt(file, name);
  }

  const parsed = schema.safeParse(value);

  return parsed.success ? { status: 'ok', value: parsed.data } : backUpCorrupt(file, name);
}

export function writeJsonFile(name: string, value: unknown): void {
  const temp = fileFor(`${name}.tmp`);

  temp.create({ overwrite: true });
  temp.writeSync(JSON.stringify(value));
  temp.moveSync(fileFor(name), { overwrite: true });
}

export function deleteJsonFile(name: string): void {
  const file = fileFor(name);

  if (file.exists) {
    file.delete();
  }
}
