import { randomUUID } from 'expo-crypto';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { requestPdf } from '../../core/http-client';
import { documentPath, type DocumentKind, type StatementQuery } from './document-path';

export async function shareDocument(kind: DocumentKind, id: string, query?: StatementQuery) {
  if (!await Sharing.isAvailableAsync()) {
    throw new Error('Sharing unavailable');
  }

  const bytes = await requestPdf(documentPath(kind, id, query));
  const file = new File(Paths.cache, `TezAccount-${kind}-${randomUUID()}.pdf`);

  file.create();

  try {
    await file.write(bytes);
    await Sharing.shareAsync(file.uri, {
      mimeType: 'application/pdf',
      UTI: 'com.adobe.pdf',
      dialogTitle: `Share ${kind} PDF`,
    });
  } catch (error) {
    if (file.exists) {
      file.delete();
    }

    throw error;
  }
}
