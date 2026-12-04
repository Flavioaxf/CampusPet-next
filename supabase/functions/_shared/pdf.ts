// Validação de comprovantes em PDF no servidor (docs/05 §6). Módulo puro (sem APIs do Deno),
// testado também no Vitest. Não interpreta o documento: confere assinatura, estrutura mínima
// (startxref → tabela ou fluxo de referências cruzadas, trailer com /Root, %%EOF) e recusa
// nomes de recursos ativos ou cifrados encontrados no texto não comprimido (inclusive com escapes
// `#xx` em nomes). Limitação conhecida: conteúdo dentro de fluxos comprimidos (por exemplo,
// object streams) não é inspecionado; por isso o PDF é sempre servido como anexo, nunca exibido
// pela aplicação, com `nosniff` e CSP `sandbox` (registro de continuidade).

export const MAX_PDF_BYTES = 10 * 1024 * 1024;

export type PdfError = 'empty' | 'too_large' | 'unsupported_type' | 'malformed' | 'active_content';
export type PdfCheck = { ok: true } | { ok: false; error: PdfError };

// Ações, scripts, anexos embutidos, formulários dinâmicos e cifragem (que impede a inspeção).
const FORBIDDEN_NAMES = new Set([
  'JavaScript',
  'JS',
  'OpenAction',
  'AA',
  'Launch',
  'EmbeddedFile',
  'EmbeddedFiles',
  'RichMedia',
  'XFA',
  'SubmitForm',
  'ImportData',
  'GoToR',
  'GoToE',
  'Encrypt',
]);

const HEADER = '%PDF-';

/** Decodifica escapes `#xx` de nomes PDF (ISO 32000-1 §7.3.5). */
function decodeName(raw: string): string {
  return raw.replace(/#([0-9A-Fa-f]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
}

/** `/Root n g R` do dicionário aponta para um objeto indireto `n g obj` do tipo `/Catalog`. */
function rootIsCatalog(text: string, dictionary: string): boolean {
  const root = /\/Root\s+(\d{1,10})\s+(\d{1,5})\s+R/.exec(dictionary);
  if (!root) return false;
  const catalog = new RegExp(
    `(?:^|[\\s>])${root[1]}\\s+${root[2]}\\s+obj\\s*<<(?:(?!endobj)[\\s\\S]){0,4096}?\\/Type\\s*\\/Catalog(?![A-Za-z])`,
  );
  return catalog.test(text);
}

/**
 * Estrutura mínima de documento (ISO 32000-1 §7.5): `startxref <n>` seguido de `%%EOF` no fim do
 * arquivo, apontando para uma tabela `xref` seguida de `trailer`, ou para um objeto de fluxo
 * `/Type /XRef` com `stream`/`endstream`; em ambos, `/Root` precisa resolver para um objeto
 * `/Catalog`. Não interpreta páginas nem conteúdo.
 */
function hasDocumentStructure(text: string): boolean {
  const tail = /startxref\s+(\d{1,10})\s+%%EOF\s*$/.exec(text.slice(-1024));
  if (!tail) return false;
  const offset = Number(tail[1]);
  if (!Number.isSafeInteger(offset) || offset < HEADER.length || offset >= text.length) return false;
  const at = text.slice(offset, offset + 65536);
  if (at.startsWith('xref')) {
    if (!/^xref\s+\d+\s+\d+\s+\d{10} \d{5} [nf]/.test(at)) return false;
    const trailer = /trailer\s*(<<[\s\S]{0,4096}?>>)\s*startxref/.exec(text.slice(offset));
    return trailer !== null && rootIsCatalog(text, trailer[1] ?? '');
  }
  const stream = /^\d+\s+\d+\s+obj\s*(<<[\s\S]{0,4096}?>>)\s*stream\r?\n/.exec(at);
  if (!stream) return false;
  const dictionary = stream[1] ?? '';
  if (!/\/Type\s*\/XRef(?![A-Za-z])/.test(dictionary)) return false;
  if (!/endstream\s*endobj/.test(at.slice(stream[0].length))) return false;
  return rootIsCatalog(text, dictionary);
}

export function inspectPdf(bytes: Uint8Array, maxBytes: number = MAX_PDF_BYTES): PdfCheck {
  if (bytes.length === 0) return { ok: false, error: 'empty' };
  if (bytes.length > maxBytes) return { ok: false, error: 'too_large' };
  if (bytes.length < 16) return { ok: false, error: 'unsupported_type' };
  // latin1: um caractere por byte, sem perder bytes binários.
  const text = new TextDecoder('latin1').decode(bytes);
  if (!text.startsWith(HEADER) || !/^%PDF-[12]\.[0-9]/.test(text)) return { ok: false, error: 'unsupported_type' };
  if (!hasDocumentStructure(text)) return { ok: false, error: 'malformed' };
  // Nomes: barra seguida de caracteres regulares (sem delimitadores nem espaço).
  const names = text.matchAll(/\/([^\s/[\]<>(){}%]+)/g);
  for (const m of names) {
    if (FORBIDDEN_NAMES.has(decodeName(m[1] ?? ''))) return { ok: false, error: 'active_content' };
  }
  return { ok: true };
}
