// Soma exata de valores monetários em texto decimal ("1234.50"), sem ponto flutuante (RN-12).

function toCents(value: string): bigint {
  const m = /^(-?)(\d+)\.(\d{2})$/.exec(value.trim());
  if (!m) throw new Error(`valor monetário inválido: ${value}`);
  const cents = BigInt(m[2]!) * 100n + BigInt(m[3]!);
  return m[1] === '-' ? -cents : cents;
}

function fromCents(cents: bigint): string {
  const negative = cents < 0n;
  const abs = negative ? -cents : cents;
  const units = abs / 100n;
  const rest = (abs % 100n).toString().padStart(2, '0');
  return `${negative ? '-' : ''}${units.toString()}.${rest}`;
}

export function sumMoney(values: Array<string | null | undefined>): string {
  return fromCents(values.reduce<bigint>((acc, v) => (v ? acc + toCents(v) : acc), 0n));
}

export function subtractMoney(a: string, b: string): string {
  return fromCents(toCents(a) - toCents(b));
}
