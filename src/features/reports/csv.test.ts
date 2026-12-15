import { describe, expect, it } from 'vitest';
import { BOM, date, dateCell, money, moneyCell, neutralize, num, text, toCsv } from './csv';

const body = (csv: string) => (csv.startsWith(BOM) ? csv.slice(BOM.length) : csv);

describe('CSV dos relatórios', () => {
  it('neutraliza texto que a planilha leria como fórmula', () => {
    for (const value of ['=HIPERLINK("x";"y")', '+1', '-1+2', '@SOMA(A1)', '\tx', '\rx']) {
      expect(neutralize(value).startsWith("'")).toBe(true);
    }
    expect(neutralize('Ração')).toBe('Ração');
    expect(neutralize('a=b')).toBe('a=b');
  });

  it('não altera números nem valores monetários negativos do sistema', () => {
    const csv = body(toCsv(['Animal', 'Líquido', 'Lançamentos'], [[text('Um'), money('-30.00'), num(0)]]));
    expect(csv).toBe('Animal;Líquido;Lançamentos\r\nUm;-30,00;0\r\n');
  });

  it('protege a célula e mantém aspas e separadores dentro do campo', () => {
    const csv = body(toCsv(['Descrição'], [[text('=HIPERLINK("x";"y")')], [text('Linha 1\nLinha 2')]]));
    expect(csv).toBe('Descrição\r\n"\'=HIPERLINK(""x"";""y"")"\r\n"Linha 1\nLinha 2"\r\n');
  });

  it('usa BOM, separador ponto e vírgula, vírgula decimal e data brasileira', () => {
    const csv = toCsv(['Data', 'Valor'], [[date('2026-12-07'), money('1270.00')]]);
    expect(csv.startsWith(BOM)).toBe(true);
    expect(body(csv)).toBe('Data;Valor\r\n07/12/2026;1270,00\r\n');
  });

  it('campos vazios ficam vazios', () => {
    expect(body(toCsv(['A', 'B', 'C'], [[text(null), money(undefined), date('')]]))).toBe('A;B;C\r\n;;\r\n');
  });

  it('recusa valores fora do formato em vez de exportar algo diferente da tela', () => {
    expect(() => moneyCell('12,5')).toThrow();
    expect(() => dateCell('07/12/2026')).toThrow();
  });
});
