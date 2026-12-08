// Períodos mensais do painel. Datas de domínio (AAAA-MM-DD) no fuso institucional; a conta é
// feita em UTC só para obter dia da semana, último dia do mês e nomes, sem conversão de fuso.

function parts(value: string) {
  const [y = 0, m = 1, d = 1] = value.split('-').map(Number);
  return { y, m, d };
}

/** Primeiro e último dia do mês (AAAA-MM), com o fim limitado a hoje. */
export function monthPeriod(month: string, today: string) {
  const { y, m } = parts(month);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const end = `${month}-${String(lastDay).padStart(2, '0')}`;
  return { from: `${month}-01`, to: end < today ? end : today };
}

export function shiftMonth(month: string, delta: number) {
  const { y, m } = parts(month);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** "Dezembro de 2026". */
export function monthLabel(month: string) {
  const { y, m } = parts(month);
  return capitalize(
    new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
      new Date(Date.UTC(y, m - 1, 1)),
    ),
  );
}

/** "Dez". */
export function monthShort(month: string) {
  const { y, m } = parts(month);
  return capitalize(
    new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: 'UTC' })
      .format(new Date(Date.UTC(y, m - 1, 1)))
      .replace('.', ''),
  );
}

/** "Segunda-feira, 7 de dezembro". */
export function longDate(day: string) {
  const { y, m, d } = parts(day);
  return capitalize(
    new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
      new Date(Date.UTC(y, m - 1, d)),
    ),
  );
}
