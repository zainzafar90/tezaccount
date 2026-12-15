import { randomUUID } from 'expo-crypto';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { requestPdf } from '../../core/http-client';
import { documentPath, type DocumentKind } from './document-path';

export async function shareDocument(kind: DocumentKind, id: string) {
  if (!await Sharing.isAvailableAsync()) {
    throw new Error('Sharing unavailable');
  }

  const bytes = await requestPdf(documentPath(kind, id));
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
