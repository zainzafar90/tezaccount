import { useMutation } from '@tanstack/react-query';
import { Share } from 'react-native';
import { ApiError, logFailure, userMessage } from '../../core/api-error';
import { apiBaseUrl } from '../../core/http-client';
import { Button, IconButton } from '../../design/button';
import { useToast } from '../../design/toast';
import { accessFor } from '../auth/permissions';
import { useWorkspace } from '../auth/workspace-context';
import { khataLink, type DocumentKind, type StatementQuery } from './document-path';
import { shareDocument } from './document-share';

interface SharePdfProps {
  kind: DocumentKind;
  id: string;
  query?: StatementQuery;
  compact?: boolean;
  size?: 'sm' | 'md';
  label?: string;
}

export function SharePdf({ kind, id, query, compact, size = 'sm', label = `Share ${kind} PDF` }: SharePdfProps) {
  const toast = useToast();
  const { session, online } = useWorkspace();
  const share = useMutation({
    mutationFn: () => shareDocument(kind, id, query),
    onError: (error) => {
      logFailure(`Share ${kind} PDF`, error);
      toast(error instanceof ApiError ? userMessage(error) : 'Couldn’t open the share sheet. Try again.');
    },
  });
  const access = accessFor(session);
  const allowed: Record<DocumentKind, boolean> = {
    invoice: access.invoices || access.salesCredits,
    receipt: access.receipts,
    statement: access.customers && access.khata,
    'supplier-bill': access.bills || access.supplierCredits,
    'supplier-payment': access.payments,
    'supplier-statement': access.suppliers && access.cost,
  };

  if (!allowed[kind]) {
    return null;
  }

  if (compact) {
    return (
      <IconButton label={label} icon="share-outline" disabled={!online || share.isPending} onPress={() => share.mutate()} />
    );
  }

  return (
    <Button
      label={label} icon="share-outline" tone="secondary" size={size}
      disabled={!online} busy={share.isPending} onPress={() => share.mutate()}
    />
  );
}

export function ShareKhataLink({ token, compact }: { token?: string | null; compact?: boolean }) {
  const { session, online } = useWorkspace();
  const toast = useToast();
  const share = useMutation({
    mutationFn: () => Share.share({ message: khataLink(apiBaseUrl(), token ?? '') }),
    onError: (error) => {
      logFailure('Share public Khata link', error);
      toast('Couldn’t share the Khata link. Try again.');
    },
  });
  const access = accessFor(session);

  if (!token || !access.customers || !access.khata || !access.publicKhata) {
    return null;
  }

  if (compact) {
    return (
      <IconButton label="Share Khata link" icon="link-outline" disabled={!online || share.isPending} onPress={() => share.mutate()} />
    );
  }

  return (
    <Button
      label="Live Khata link" icon="link-outline" tone="secondary" size="sm"
      disabled={!online} busy={share.isPending} onPress={() => share.mutate()}
    />
  );
}
