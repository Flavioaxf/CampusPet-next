import { useState } from 'react';

/**
 * Guarda o primeiro valor definido e não nulo recebido e o mantém, mesmo que reconsultas posteriores
 * devolvam outro valor, `null` ou erro. Usado para fixar o pedido escolhido enquanto um formulário
 * está aberto, sem desmontá-lo (e apagar o que foi digitado) quando o cache é invalidado.
 */
export function useFirstValue<T>(value: T | null | undefined): T | undefined {
  const [first, setFirst] = useState<T | undefined>(undefined);
  if (first === undefined && value !== undefined && value !== null) {
    setFirst(value);
    return value;
  }
  return first;
}
