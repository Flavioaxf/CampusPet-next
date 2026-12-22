// Identidade e fuso institucionais no cliente (RF-16; RN-12/18). O backend é a fonte da verdade:
// valida contraste, fuso e datas de novo; aqui só se antecipa a mensagem e se aplica o tema.

export const DEFAULT_TIMEZONE = 'America/Fortaleza';
export const DEFAULT_PRIMARY = '#185a42';
export const DEFAULT_SECONDARY = '#134734';
export const MIN_CONTRAST = 4.5;

let currentTimezone = DEFAULT_TIMEZONE;

/** Fuso lido da configuração institucional (painel) ou do padrão documentado até carregar. */
export function setInstitutionTimezone(tz: string | null | undefined) {
  currentTimezone = tz && isValidTimezone(tz) ? tz : DEFAULT_TIMEZONE;
}

export function getInstitutionTimezone() {
  return currentTimezone;
}

export function isValidTimezone(tz: string) {
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Data de hoje (AAAA-MM-DD) no fuso institucional. */
export function institutionToday(now: Date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: currentTimezone }).format(now);
}

/** Fusos oferecidos na configuração (Brasil); o backend aceita qualquer nome IANA válido. */
export const TIMEZONE_OPTIONS = [
  { value: 'America/Fortaleza', label: 'Fortaleza: CE, RN, PB, PI e MA (UTC−3)' },
  { value: 'America/Sao_Paulo', label: 'São Paulo e Brasília: SP, RJ, MG, ES, PR, SC, RS, GO e DF (UTC−3)' },
  { value: 'America/Recife', label: 'Recife: PE (UTC−3)' },
  { value: 'America/Bahia', label: 'Salvador: BA (UTC−3)' },
  { value: 'America/Maceio', label: 'Maceió: AL e SE (UTC−3)' },
  { value: 'America/Belem', label: 'Belém: AP e leste do PA (UTC−3)' },
  { value: 'America/Santarem', label: 'Santarém: oeste do PA (UTC−3)' },
  { value: 'America/Araguaina', label: 'Araguaína: TO (UTC−3)' },
  { value: 'America/Manaus', label: 'Manaus: AM (UTC−4)' },
  { value: 'America/Cuiaba', label: 'Cuiabá: MT (UTC−4)' },
  { value: 'America/Campo_Grande', label: 'Campo Grande: MS (UTC−4)' },
  { value: 'America/Porto_Velho', label: 'Porto Velho: RO (UTC−4)' },
  { value: 'America/Boa_Vista', label: 'Boa Vista: RR (UTC−4)' },
  { value: 'America/Rio_Branco', label: 'Rio Branco: AC (UTC−5)' },
  { value: 'America/Noronha', label: 'Fernando de Noronha (UTC−2)' },
] as const;

const HEX_RE = /^#[0-9a-f]{6}$/;

/** Razão de contraste WCAG entre a cor e o branco (mesma fórmula da validação no banco). */
export function contrastWithWhite(hex: string): number {
  const value = hex.toLowerCase();
  if (!HEX_RE.test(value)) return 0;
  const channel = (i: number) => {
    const c = parseInt(value.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const l = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  return Math.round((1.05 / (l + 0.05)) * 100) / 100;
}

export function isValidHexColor(hex: string) {
  return HEX_RE.test(hex.toLowerCase());
}

/**
 * Link do WhatsApp de adoção com mensagem não sensível (06 §5, UC-03). O número vem da
 * configuração (somente dígitos, com DDI); nenhum dado do visitante é incluído.
 */
export function whatsappLink(number: string, animalName: string) {
  const digits = number.replace(/\D/g, '');
  const text = `Olá! Vi ${animalName} no portal de adoção e gostaria de saber mais.`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

/**
 * Aplica as cores institucionais aos tokens do tema (botões, links e destaques). `null` volta à
 * marca neutra padrão (entrada sem portal).
 */
export function applyBrandTheme(colors: { primary: string; secondary: string } | null) {
  const root = document.documentElement.style;
  if (!colors || !isValidHexColor(colors.primary) || !isValidHexColor(colors.secondary)) {
    for (const name of ['50', '100', '600', '700', '800', 'solid', 'solid-strong'])
      root.removeProperty(`--color-brand-${name}`);
    root.removeProperty('--brand-primary');
    root.removeProperty('--brand-secondary');
    return;
  }
  // Cores cruas, usadas pelo modo escuro do painel para derivar tons claros de texto (B-47).
  root.setProperty('--brand-primary', colors.primary);
  root.setProperty('--brand-secondary', colors.secondary);
  root.setProperty('--color-brand-solid', colors.primary);
  root.setProperty('--color-brand-solid-strong', colors.secondary);
  root.setProperty('--color-brand-700', colors.primary);
  root.setProperty('--color-brand-600', colors.primary);
  root.setProperty('--color-brand-800', colors.secondary);
  root.setProperty('--color-brand-100', `color-mix(in srgb, ${colors.primary} 16%, white)`);
  root.setProperty('--color-brand-50', `color-mix(in srgb, ${colors.primary} 7%, white)`);
}
