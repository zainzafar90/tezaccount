export function escapePdf(raw: string): string {
  return !raw.includes('\\') && !raw.includes('(') && !raw.includes(')')
    ? raw
    : raw.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

export function assemblePdf14(pageW: number, pageH: number, pageStreams: Buffer[]): Buffer {
  const chunks: Buffer[] = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'binary')];
  const offsets: number[] = [0];
  let byteLen = chunks[0]?.length ?? 0;

  const push = (body: string | Buffer[]) => {
    offsets.push(byteLen);
    const list = typeof body === 'string'
      ? [Buffer.from(`${offsets.length - 1} 0 obj\n${body}\nendobj\n`, 'latin1')]
      : [Buffer.from(`${offsets.length - 1} 0 obj\n`, 'latin1'), ...body, Buffer.from('\nendobj\n', 'latin1')];

    for (const b of list) {
      chunks.push(b);
      byteLen += b.length;
    }
  };

  const pageKids = pageStreams.map((_, idx) => `${5 + idx * 2} 0 R`).join(' ');

  push('<< /Type /Catalog /Pages 2 0 R >>');
  push(`<< /Type /Pages /Kids [${pageKids}] /Count ${pageStreams.length} >>`);
  push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');

  for (let i = 0; i < pageStreams.length; i += 1) {
    const st = pageStreams[i] ?? Buffer.alloc(0);

    push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`);
    push([Buffer.from(`<< /Length ${st.length} /Filter /FlateDecode >>\nstream\n`, 'latin1'), st, Buffer.from('\nendstream', 'latin1')]);
  }

  const xrefOffset = byteLen;
  const xref = [`xref\n0 ${offsets.length}\n0000000000 65535 f \n`, ...offsets.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`), `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`];

  chunks.push(Buffer.from(xref.join(''), 'latin1'));

  return Buffer.concat(chunks);
}
