// Valores monetários como texto decimal exato (RN-12, 05 §3): nada passa por `number`. O banco
// guarda numeric(14,2) e recebe/devolve strings canônicas "1234.50".

const MAX_INTEGER_DIGITS = 12;

/**
 * Converte a digitação em pt-BR para a forma canônica "1234.50", ou `null` se inválida.
 * Aceita "1.234,56", "1234,56", "1234", "1234.5" (ponto decimal só com 1–2 casas) e
 * "1.234" (milhar). Não aceita sinal, mais de duas casas ou zero.
 */
export function parseMoneyInput(raw: string): string | null {
  const s = raw
    .trim()
    .replace(/^R\$\s*/i, '')
    .replace(/\s/g, '');
  if (!s) return null;
  let integer: string;
  let fraction = '';
  if (s.includes(',')) {
    const parts = s.split(',');
    if (parts.length !== 2) return null;
    integer = parts[0] ?? '';
    fraction = parts[1] ?? '';
    if (integer.includes('.')) {
      if (!/^\d{1,3}(\.\d{3})+$/.test(integer)) return null;
      integer = integer.replace(/\./g, '');
    }
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    integer = s.replace(/\./g, '');
  } else {
    const parts = s.split('.');
    if (parts.length > 2) return null;
    integer = parts[0] ?? '';
    fraction = parts[1] ?? '';
  }
  if (!/^\d+$/.test(integer) || !/^\d{0,2}$/.test(fraction)) return null;
  integer = integer.replace(/^0+(?=\d)/, '');
  if (integer.length > MAX_INTEGER_DIGITS) return null;
  const canonical = `${integer}.${fraction.padEnd(2, '0')}`;
  return /^0\.00$/.test(canonical) ? null : canonical;
}

/** Formata texto decimal ("-1234.5", "0.00") como moeda brasileira, sem aritmética de ponto flutuante. */
export function formatBRL(value: string | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!m) return value;
  const [, sign, intPart = '0', frac = ''] = m;
  const grouped = intPart.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const negative = sign === '-' && /[1-9]/.test(intPart + frac);
  return `${negative ? '-' : ''}R$ ${grouped},${frac.padEnd(2, '0')}`;
}

/** Quantidade de material (até 3 casas) na forma canônica "2.5", ou `null`. */
export function parseQuantityInput(raw: string): string | null {
  const s = raw.trim().replace(',', '.');
  if (!/^\d{1,9}(\.\d{1,3})?$/.test(s)) return null;
  const canonical = s.replace(/^0+(?=\d)/, '');
  return /^0(\.0+)?$/.test(canonical) ? null : canonical;
}

/**
 * Máscara de moeda durante a digitação (B-35), no estilo de caixa eletrônico: a vírgula fica fixa
 * antes dos dois últimos dígitos e cada dígito novo entra pela direita, empurrando os anteriores
 * ("1" → "R$ 0,01", "15" → "R$ 0,15", "1500" → "R$ 15,00"); apagar tira o último dígito. Só muda a
 * exibição: o valor gravado continua vindo de `parseMoneyInput`, em texto decimal exato.
 *
 * - Texto preenchido de uma vez, sem o "R$" da máscara (colado ou preenchido automaticamente), é
 *   lido como valor em reais ("150" → "R$ 150,00", "1.234,56"); se não for um valor válido, fica
 *   como veio, para a validação recusar, em vez de virar outro número.
 * - Nada é descartado: dígitos além do limite continuam no campo e a validação recusa o valor.
 */
export function maskMoneyTyping(raw: string): string {
  const masked = /^\s*R\$/i.test(raw);
  if (!masked && raw.trim().length > 1) {
    const canonical = parseMoneyInput(raw);
    return canonical ? formatBRL(canonical) : raw;
  }
  const digits = raw.replace(/\D/g, '').replace(/^0+/, '');
  if (!digits) return '';
  const padded = digits.padStart(3, '0');
  const integer = padded.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `R$ ${integer},${padded.slice(-2)}`;
}

/** Ao sair do campo, completa os centavos ("R$ 1.234,5" → "R$ 1.234,50"); valor inválido fica como está. */
export function formatMoneyInput(raw: string): string {
  const canonical = parseMoneyInput(raw);
  return canonical ? formatBRL(canonical) : raw;
}
