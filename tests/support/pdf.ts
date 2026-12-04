// PDF sintético mínimo com tabela de referências cruzadas e offsets corretos, para testes.
export function makePdfText(catalogExtra = ''): string {
  const objects = [`<</Type/Catalog/Pages 2 0 R${catalogExtra}>>`, '<</Type/Pages/Kids[]/Count 0>>'];
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj${body}endobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, '0')} 00000 n \n`;
  out += `trailer<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
  return out;
}

export function makePdf(catalogExtra = ''): Uint8Array {
  return new TextEncoder().encode(makePdfText(catalogExtra));
}

/**
 * PDF 1.5 com referências cruzadas em fluxo (`/Type /XRef`, `/W [1 2 1]`, sem compressão), com
 * offsets corretos. As opções geram variantes inválidas para os testes.
 */
export function makePdfWithXrefStream(options: { root?: string; omitStream?: boolean } = {}): Uint8Array {
  let out = '%PDF-1.5\n';
  const offsets: number[] = [];
  offsets.push(out.length);
  out += '1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n';
  offsets.push(out.length);
  out += '2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\n';
  const xref = out.length;
  offsets.push(xref);
  const entry = (type: number, field: number, gen: number) =>
    String.fromCharCode(type, (field >> 8) & 0xff, field & 0xff, gen);
  const data = entry(0, 0, 255) + offsets.map((o) => entry(1, o, 0)).join('');
  const dict = `<</Type/XRef/Size 4/W[1 2 1]/Root ${options.root ?? '1 0 R'}/Length ${data.length}>>`;
  out += options.omitStream ? `3 0 obj${dict}endobj\n` : `3 0 obj${dict}stream\n${data}\nendstream\nendobj\n`;
  out += `startxref\n${xref}\n%%EOF\n`;
  return Uint8Array.from(out, (c) => c.charCodeAt(0));
}
