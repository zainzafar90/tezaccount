import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ChequeFormat } from '@tezaccount/shared';
import { useRef, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../../app/api-error-message';
import { requestJson } from '../../../app/http-client';
import { queryKeys } from '../../../app/query-keys';
import { useScopedQueryKey, useTenantQuery } from '../../../app/use-tenant-query';
import { chequeAmount, chequeDate, type ChequeDetails, type ChequeField } from './cheque-layout';

interface LeafProps {
  format: ChequeFormat;
  cheque: Pick<ChequeDetails, 'partyName' | 'chequeDate' | 'chequeNumber' | 'amountMinor'>;
  ref: Ref<SVGSVGElement>;
}

function wrapWords(text: string, max: number) {
  const lines: string[] = [];

  for (const word of text.split(' ')) {
    const previous = lines.at(-1);

    if (previous && previous.length + word.length + 1 <= max) {
      lines[lines.length - 1] = previous + ' ' + word;
    } else {
      lines.push(word);
    }
  }

  return lines;
}

export function ChequeLeaf({ format, cheque, ref }: LeafProps) {
  const { fields, width, height, dateStyle, pitch, offsetX, offsetY } = format;
  const values = {
    ...chequeAmount(cheque.amountMinor, format.stars), date: chequeDate(cheque.chequeDate, dateStyle),
    payee: cheque.partyName, number: cheque.chequeNumber, crossing: 'A/C PAYEE ONLY',
  };

  function draw(key: ChequeField) {
    const f = fields[key];

    if (!f.enabled) {
      return null;
    }

    const size = f.size * 25.4 / 72;
    const available = key === 'date' && dateStyle === 'boxed' ? f.width - pitch * 8 : f.width;
    const x = { start: 0, middle: available / 2, end: available }[f.align];
    const text = values[key];
    const lines = key === 'words' ? wrapWords(text, Math.floor(f.width / (size * 0.56))) : [text];
    const transform = 'translate(' + (f.x + offsetX) + ' ' + (f.y + offsetY) + ') rotate(' + f.rotation + ')';

    return (
      <g key={key} transform={transform} fontSize={size} fontWeight={f.bold ? 'bold' : 'normal'} data-width={f.width}>
        {key === 'crossing' && <path stroke="black" strokeWidth="0.35" d={'M0 -4h' + f.width + 'M0 1.6h' + f.width} />}
        {key === 'date' && dateStyle === 'boxed'
          ? [...text].map((digit, i) => <text key={i} x={x + i * pitch + pitch / 2} textAnchor="middle">{digit}</text>)
          : lines.map((value, i) => <text key={i} x={x} y={i * size * 1.35} textAnchor={f.align}>{value}</text>)}
      </g>
    );
  }

  return (
    <svg
      ref={ref} viewBox={'0 0 ' + width + ' ' + height} width={width + 'mm'} height={height + 'mm'}
      className="relative h-auto w-full" fontFamily="Arial, sans-serif" fill="black" direction="ltr"
    >
      {(Object.keys(fields) as ChequeField[]).map(draw)}
    </svg>
  );
}

export function prepareCheque(frame: HTMLIFrameElement, leaf: SVGSVGElement, format: ChequeFormat) {
  const doc = frame.contentDocument;
  const win = frame.contentWindow;

  if (!doc || !win) {
    return false;
  }

  const style = doc.createElement('style');
  const copy = doc.importNode(leaf, true);

  style.textContent = '@page { size: ' + format.width + 'mm ' + format.height + 'mm; margin: 0; } body { margin: 0; } svg { display: block; }';
  doc.head.replaceChildren(style);
  doc.body.replaceChildren(copy);

  const bounds = copy.getBoundingClientRect();
  const boxes: DOMRect[] = [];

  for (const group of copy.querySelectorAll('g')) {
    const box = group.getBoundingClientRect();
    const outside = box.left < bounds.left || box.right > bounds.right || box.top < bounds.top || box.bottom > bounds.bottom;
    const overlaps = boxes.some(b => box.left < b.right && b.left < box.right && box.bottom > b.top && b.bottom > box.top);

    if (outside || overlaps || group.getBBox().width > Number(group.dataset.width) + 0.01) {
      doc.body.replaceChildren();

      return false;
    }

    boxes.push(box);
  }

  return true;
}

interface Preview {
  cheque: ChequeDetails;
  version: string;
  requestCount: number;
  recent: { requestedAt: string; reason: string | null }[];
}

export function useChequePrint(cheque: ChequeDetails | undefined, format: ChequeFormat, reason: string, onSettled: () => void) {
  const { t } = useTranslation('banking');
  const frame = useRef<HTMLIFrameElement>(null);
  const leaf = useRef<SVGSVGElement>(null);
  const client = useQueryClient();
  const baseKey = [...queryKeys.banking, 'cheque-preview', cheque?.id];
  const scopedKey = useScopedQueryKey(baseKey);
  const path = '/api/banking/pdcs/' + cheque?.id + '/print';
  const preview = useTenantQuery({
    queryKey: baseKey, enabled: Boolean(cheque), gcTime: 0, retry: false, refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const current = await requestJson<Preview>(path + '?history=1', { signal, cache: 'no-store' });

      if (!cheque || !current.cheque || (Object.keys(current.cheque) as (keyof ChequeDetails)[]).some(key => current.cheque[key] !== cheque[key])) {
        throw new Error(t('printing.changed'));
      }

      return current;
    },
  });
  const print = useMutation({
    mutationFn: async ({ version, requestCount }: Preview) => {
      if (!frame.current || !leaf.current || !prepareCheque(frame.current, leaf.current, format)) {
        throw new Error(t('printing.overflow'));
      }

      const result = await requestJson<Preview>(path, {
        method: 'POST',
        body: JSON.stringify({ version, expectedCount: requestCount, confirmReprint: requestCount > 0, reason: reason.trim() || undefined }),
      });

      if (result.requestCount !== requestCount + 1 || result.version !== version) {
        throw new Error(t('printing.changed'));
      }

      return result;
    },
    onSuccess: result => {
      client.setQueryData(scopedKey, result);
      onSettled();
      frame.current?.contentWindow?.print();
    },
    onError: err => {
      frame.current?.contentDocument?.body.replaceChildren();
      onSettled();
      toast.error(apiErrorMessage(err));
      void client.invalidateQueries({ queryKey: baseKey });
    },
  });

  return { preview, print, frame, leaf };
}
