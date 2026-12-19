// Telefones da instituição (B-53): país escolhido numa lista, com o Brasil como padrão, e número no
// formato do país. O formulário trabalha com "+<DDI><número>"; o backend valida de novo.

export const OTHER_COUNTRY = 'other';
export const DEFAULT_COUNTRY = 'BR';

export type CountryCode =
  'BR' | 'AR' | 'BO' | 'CL' | 'CO' | 'PY' | 'PE' | 'UY' | 'PT' | 'ES' | 'FR' | 'IT' | 'DE' | 'US';

export const COUNTRIES: ReadonlyArray<{ code: CountryCode; name: string; dial: string }> = [
  { code: 'BR', name: 'Brasil', dial: '55' },
  { code: 'DE', name: 'Alemanha', dial: '49' },
  { code: 'AR', name: 'Argentina', dial: '54' },
  { code: 'BO', name: 'Bolívia', dial: '591' },
  { code: 'CL', name: 'Chile', dial: '56' },
  { code: 'CO', name: 'Colômbia', dial: '57' },
  { code: 'ES', name: 'Espanha', dial: '34' },
  { code: 'US', name: 'EUA e Canadá', dial: '1' },
  { code: 'FR', name: 'França', dial: '33' },
  { code: 'IT', name: 'Itália', dial: '39' },
  { code: 'PY', name: 'Paraguai', dial: '595' },
  { code: 'PE', name: 'Peru', dial: '51' },
  { code: 'PT', name: 'Portugal', dial: '351' },
  { code: 'UY', name: 'Uruguai', dial: '598' },
];

export type PhoneCountry = CountryCode | typeof OTHER_COUNTRY;
export type Phone = { country: PhoneCountry; national: string };

const onlyDigits = (value: string) => value.replace(/\D/g, '');

// DDD de dois dígitos sem zero, seguido de fixo (8 dígitos) ou celular (9 dígitos).
const BR_REGULAR = /^[1-9][1-9](?:[2-5]\d{7}|9\d{8})$/;
// Números nacionais sem DDD: 0800, 0300 e parecidos.
const BR_SERVICE = /^0[3589]00\d{6,7}$/;

export const dialOf = (country: PhoneCountry) => COUNTRIES.find((c) => c.code === country)?.dial ?? '';

/**
 * Lê um telefone guardado. Com "+", o DDI é explícito. Sem "+" (cadastros anteriores ao B-53), só é
 * reconhecido o formato brasileiro; o resto fica em "Outro país", sem adivinhar.
 */
export function parsePhone(value: string | null | undefined): Phone {
  const text = (value ?? '').trim();
  const digits = onlyDigits(text);
  if (!digits) return { country: DEFAULT_COUNTRY, national: '' };
  if (text.startsWith('+')) {
    const found = [...COUNTRIES]
      .sort((a, b) => b.dial.length - a.dial.length)
      .find((country) => digits.startsWith(country.dial));
    return found
      ? { country: found.code, national: digits.slice(found.dial.length) }
      : { country: OTHER_COUNTRY, national: digits };
  }
  if (BR_REGULAR.test(digits) || BR_SERVICE.test(digits)) return { country: 'BR', national: digits };
  if (digits.startsWith('55') && BR_REGULAR.test(digits.slice(2))) return { country: 'BR', national: digits.slice(2) };
  return { country: OTHER_COUNTRY, national: digits };
}

/** "+<DDI><número>", ou vazio quando não há número. */
export function toInternational({ country, national }: Phone): string {
  const digits = onlyDigits(national);
  return digits ? `+${dialOf(country)}${digits}` : '';
}

/** Número no formato do país. Só o Brasil tem máscara própria; aceita número ainda incompleto. */
export function formatNational(country: PhoneCountry, national: string): string {
  const d = onlyDigits(national);
  if (country !== 'BR') return d;
  if (d.startsWith('0')) return [d.slice(0, 4), d.slice(4, 7), d.slice(7)].filter(Boolean).join(' ');
  if (d.length <= 2) return d;
  const rest = d.slice(2);
  const cut = rest.length > 8 ? 5 : 4;
  return `(${d.slice(0, 2)}) ${rest.length > cut ? `${rest.slice(0, cut)}-${rest.slice(cut)}` : rest}`;
}

/** Texto para visitantes: "(84) 99999-0000" no Brasil e "+351 912345678" nos demais. */
export function formatPhone(value: string): string {
  const phone = parsePhone(value);
  if (phone.country === 'BR') return formatNational('BR', phone.national);
  const dial = dialOf(phone.country);
  if (dial) return `+${dial} ${phone.national}`;
  return value.trim().startsWith('+') ? `+${phone.national}` : phone.national;
}

/** Mensagem de erro do telefone, ou `null` se estiver certo ou vazio. */
export function phoneError(value: string | null | undefined, { mobileApp = false } = {}): string | null {
  const phone = parsePhone(value);
  if (!phone.national) return null;
  if (phone.country === 'BR') {
    if (BR_REGULAR.test(phone.national) || (!mobileApp && BR_SERVICE.test(phone.national))) return null;
    return 'Confira o número: DDD e mais 8 ou 9 dígitos, por exemplo (84) 99999-0000.';
  }
  const total = dialOf(phone.country).length + phone.national.length;
  if (total >= (mobileApp ? 10 : 8) && total <= 15) return null;
  return phone.country === OTHER_COUNTRY
    ? 'Confira o número: código do país e número completo, só com dígitos.'
    : 'Confira o número: ele parece incompleto ou longo demais.';
}
