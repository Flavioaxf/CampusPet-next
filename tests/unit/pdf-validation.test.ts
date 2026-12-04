import { describe, expect, it } from 'vitest';
import { inspectPdf, MAX_PDF_BYTES } from '../../supabase/functions/_shared/pdf';
import { makePdf, makePdfText, makePdfWithXrefStream } from '../support/pdf';

const enc = (s: string) => new TextEncoder().encode(s);

describe('inspectPdf', () => {
  it('aceita PDF simples, com tabela de referências cruzadas válida', () => {
    expect(inspectPdf(makePdf())).toEqual({ ok: true });
  });

  it('aceita PDF 1.5 com referências cruzadas em fluxo /Type /XRef', () => {
    expect(inspectPdf(makePdfWithXrefStream())).toEqual({ ok: true });
  });

  it('recusa fluxo XRef sem stream ou com /Root que não é catálogo', () => {
    expect(inspectPdf(makePdfWithXrefStream({ omitStream: true }))).toEqual({ ok: false, error: 'malformed' });
    expect(inspectPdf(makePdfWithXrefStream({ root: '2 0 R' }))).toEqual({ ok: false, error: 'malformed' });
    expect(inspectPdf(makePdfWithXrefStream({ root: '9 0 R' }))).toEqual({ ok: false, error: 'malformed' });
  });

  it('recusa ações, scripts, anexos, formulários dinâmicos e cifragem, inclusive com escapes #xx', () => {
    for (const body of [
      '/OpenAction 3 0 R',
      '/AA<<>>',
      '/Names<</JavaScript 4 0 R>>',
      '/S/JS',
      '/J#61vaScript 1 0 R',
      '/#4Aava#53cript 1 0 R',
      '/Launch<<>>',
      '/EmbeddedFiles<<>>',
      '/RichMedia<<>>',
      '/AcroForm<</XFA 5 0 R>>',
      '/SubmitForm<<>>',
      '/Encrypt 6 0 R',
    ]) {
      expect(inspectPdf(makePdf(body)), body).toEqual({ ok: false, error: 'active_content' });
    }
  });

  it('não confunde nomes parecidos e permitidos', () => {
    expect(inspectPdf(makePdf('/JSON 1 /AAA 2 /Author(Fulano)'))).toEqual({ ok: true });
  });

  it('recusa arquivo com os marcadores, mas sem estrutura de documento', () => {
    expect(inspectPdf(enc('%PDF-1.4\nqualquer coisa\n%%EOF\n'))).toEqual({ ok: false, error: 'malformed' });
    expect(inspectPdf(enc('%PDF-1.4\nlixo\nstartxref\n9\n%%EOF\n'))).toEqual({ ok: false, error: 'malformed' });
    // Ponteiro startxref fora do arquivo ou para lugar errado.
    const good = makePdfText();
    expect(inspectPdf(enc(good.replace(/startxref\n\d+/, 'startxref\n999999')))).toEqual({
      ok: false,
      error: 'malformed',
    });
    expect(inspectPdf(enc(good.replace(/startxref\n\d+/, 'startxref\n9')))).toEqual({ ok: false, error: 'malformed' });
    // Trailer sem /Root.
    expect(inspectPdf(enc(good.replace('/Root 1 0 R', '')))).toEqual({ ok: false, error: 'malformed' });
    // /Root apontando para objeto que não é catálogo.
    expect(inspectPdf(enc(good.replace('/Root 1 0 R', '/Root 2 0 R')))).toEqual({ ok: false, error: 'malformed' });
  });

  it('confere assinatura, vazio e limite', () => {
    expect(inspectPdf(new Uint8Array())).toEqual({ ok: false, error: 'empty' });
    expect(inspectPdf(enc('<html><script>alert(1)</script></html>'))).toEqual({ ok: false, error: 'unsupported_type' });
    expect(inspectPdf(makePdf(), 10)).toEqual({ ok: false, error: 'too_large' });
    expect(MAX_PDF_BYTES).toBe(10 * 1024 * 1024);
  });
});
