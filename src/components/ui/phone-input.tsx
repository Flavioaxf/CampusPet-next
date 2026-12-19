import { useLayoutEffect, useRef, useState, type ChangeEvent } from 'react';
import { COUNTRIES, formatNational, OTHER_COUNTRY, parsePhone, toInternational, type PhoneCountry } from '@/lib/phone';
import { Flag } from './flag';
import { Input, Select } from './form';

type Props = {
  id: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
  /** Nome do campo, para o rótulo da lista de países. */
  label: string;
  /** "+<DDI><número>", ou vazio. */
  value: string;
  onChange: (value: string) => void;
};

const MAX_DIGITS = 15;

/** Telefone com país: lista com bandeira e código (Brasil como padrão) e número com a máscara do país. */
export function PhoneInput({ label, value, onChange, ...field }: Props) {
  // O país escolhido sobrevive ao número vazio; "Outro país" não troca sozinho enquanto se digita.
  const [chosen, setChosen] = useState<PhoneCountry | null>(null);
  const parsed = parsePhone(value);
  const digits = value.replace(/\D/g, '');
  const country = chosen === OTHER_COUNTRY || !digits ? (chosen ?? parsed.country) : parsed.country;
  const national = country === OTHER_COUNTRY ? digits : parsed.national;

  // A máscara muda o texto enquanto se digita: o cursor volta para depois do mesmo dígito.
  const input = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  const shown = formatNational(country, national);
  useLayoutEffect(() => {
    if (caret.current === null || !input.current) return;
    let position = 0;
    for (let seen = 0; position < shown.length && seen < caret.current; position += 1) {
      if (/\d/.test(shown[position]!)) seen += 1;
    }
    caret.current = null;
    if (document.activeElement === input.current) input.current.setSelectionRange(position, position);
  });

  const changeCountry = (next: PhoneCountry) => {
    setChosen(next);
    onChange(toInternational({ country: next, national }));
  };

  const changeNumber = (event: ChangeEvent<HTMLInputElement>) => {
    const text = event.target.value;
    // Número colado com o código do país: "+55 84 99999-0000".
    if (text.trim().startsWith('+')) {
      const pasted = parsePhone(text);
      if (pasted.national) setChosen(pasted.country);
      onChange(toInternational(pasted));
      return;
    }
    caret.current = text.slice(0, event.target.selectionStart ?? text.length).replace(/\D/g, '').length;
    if (!chosen) setChosen(country);
    onChange(toInternational({ country, national: text.replace(/\D/g, '').slice(0, MAX_DIGITS) }));
  };

  return (
    <div className="grid grid-cols-[minmax(0,9.5rem)_minmax(0,1fr)] gap-2">
      <div className="relative">
        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center">
          <Flag country={country} />
        </span>
        <Select
          className="pr-1 pl-11"
          aria-label={`País do número: ${label}`}
          value={country}
          onChange={(e) => changeCountry(e.target.value as PhoneCountry)}
        >
          {COUNTRIES.map((c) => (
            <option key={c.code} value={c.code}>
              +{c.dial} {c.name}
            </option>
          ))}
          <option value={OTHER_COUNTRY}>Outro país</option>
        </Select>
      </div>
      <Input
        {...field}
        ref={input}
        type="tel"
        autoComplete="off"
        placeholder={country === 'BR' ? '(84) 99999-0000' : country === OTHER_COUNTRY ? 'código do país e número' : ''}
        value={shown}
        onChange={changeNumber}
      />
    </div>
  );
}
