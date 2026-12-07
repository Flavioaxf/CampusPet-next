// Exportação CSV dos relatórios (RF-15, RN-16). O arquivo é montado no navegador a partir das mesmas
// linhas exibidas na tela, sem nova consulta: tela e arquivo usam necessariamente os mesmos filtros.
//
// Formato para planilhas em português: separador ";", vírgula decimal, datas dd/mm/aaaa, UTF-8 com
// BOM e quebra de linha CRLF (RFC 4180 para aspas).
//
// Proteção contra fórmulas (OWASP "CSV Injection"): célula de texto que começa com =, +, -, @,
// tabulação ou retorno de carro recebe um apóstrofo inicial, para que a planilha a trate como texto.
// Números e valores monetários gerados pelo próprio sistema não são alterados.

export type CsvCell =
  | { kind: 'text'; value: string | null | undefined }
  | { kind: 'number'; value: number | null | undefined }
  | { kind: 'money'; value: string | null | undefined }
  | { kind: 'date'; value: string | null | undefined };

export const text = (value: string | null | undefined): CsvCell => ({ kind: 'text', value });
export const num = (value: number | null | undefined): CsvCell => ({ kind: 'number', value });
export const money = (value: string | null | undefined): CsvCell => ({ kind: 'money', value });
export const date = (value: string | null | undefined): CsvCell => ({ kind: 'date', value });

/** Marca de ordem de bytes: faz planilhas reconhecerem o UTF-8 (acentos). */
export const BOM = String.fromCharCode(0xfeff);

const FORMULA_START = /^[=+\-@\t\r]/;

/** Neutraliza texto que uma planilha poderia interpretar como fórmula. */
export function neutralize(value: string): string {
  return FORMULA_START.test(value) ? `'${value}` : value;
}

/** "1234.50" → "1234,50"; mantém o sinal; sem separador de milhar (lido como número pela planilha). */
export function moneyCell(value: string): string {
  const m = /^(-?)(\d+)\.(\d{2})$/.exec(value.trim());
  if (!m) throw new Error(`valor monetário inválido: ${value}`);
  return `${m[1]}${m[2]},${m[3]}`;
}

/** "2026-12-07" → "07/12/2026". */
export function dateCell(value: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) throw new Error(`data inválida: ${value}`);
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function render(cell: CsvCell): string {
  if (cell.value === null || cell.value === undefined || cell.value === '') return '';
  switch (cell.kind) {
    case 'number':
      if (!Number.isFinite(cell.value)) throw new Error('número inválido');
      return String(cell.value);
    case 'money':
      return moneyCell(cell.value);
    case 'date':
      return dateCell(cell.value);
    case 'text':
      return neutralize(cell.value);
  }
}

function quote(field: string): string {
  return /[;"\r\n]/.test(field) ? `"${field.replace(/"/g, '""')}"` : field;
}

/** Monta o conteúdo CSV (com BOM) a partir do cabeçalho e das linhas. */
export function toCsv(header: string[], rows: CsvCell[][]): string {
  const lines = [header.map((h) => quote(neutralize(h))), ...rows.map((row) => row.map((c) => quote(render(c))))];
  return `${BOM}${lines.map((l) => l.join(';')).join('\r\n')}\r\n`;
}

/** Baixa o CSV sem gravar nada em cache ou armazenamento do navegador (05 §8). */
export function downloadCsv(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
