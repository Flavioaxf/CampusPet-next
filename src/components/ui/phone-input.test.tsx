import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { Field } from './form';
import { PhoneInput } from './phone-input';

function Harness({ initial = '' }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <Field label="Telefone geral">
        {(p) => <PhoneInput {...p} label="Telefone geral" value={value} onChange={setValue} />}
      </Field>
      <output>{value}</output>
    </>
  );
}

const number = () => screen.getByRole('textbox', { name: 'Telefone geral' });
const country = () => screen.getByRole('combobox', { name: 'País do número: Telefone geral' });
const value = () => screen.getByRole('status').textContent;
const type = (text: string) => fireEvent.change(number(), { target: { value: text } });

describe('PhoneInput', () => {
  it('vem com o Brasil escolhido, com bandeira e máscara', () => {
    const { container } = render(<Harness />);
    expect(country()).toHaveValue('BR');
    expect(container.querySelector('svg')).toHaveAttribute('data-flag', 'BR');
    type('84999990000');
    expect(number()).toHaveValue('(84) 99999-0000');
    expect(value()).toBe('+5584999990000');
  });

  it('troca de país com o número vazio e depois digita', () => {
    render(<Harness />);
    fireEvent.change(country(), { target: { value: 'PT' } });
    expect(country()).toHaveValue('PT');
    expect(value()).toBe('');
    type('912 345 678');
    expect(value()).toBe('+351912345678');
    type('');
    expect(country()).toHaveValue('PT');
  });

  it('colar com o código do país escolhe o país', () => {
    render(<Harness />);
    type('+598 99 123 456');
    expect(country()).toHaveValue('UY');
    expect(value()).toBe('+59899123456');
  });

  it('"Outro país" não muda sozinho enquanto o código é digitado', () => {
    render(<Harness />);
    fireEvent.change(country(), { target: { value: 'other' } });
    type('1');
    expect(country()).toHaveValue('other');
    expect(number()).toHaveValue('1');
    type('1876');
    expect(number()).toHaveValue('1876');
  });

  it('mostra um telefone antigo sem código do país', () => {
    render(<Harness initial="8433330000" />);
    expect(country()).toHaveValue('BR');
    expect(number()).toHaveValue('(84) 3333-0000');
  });
});
