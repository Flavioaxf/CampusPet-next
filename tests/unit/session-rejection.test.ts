// B-26: recusa da sessão pelo PostgREST nas Edge Functions que dispensam a verificação do gateway.
// A compensação no fluxo real (registro recusado depois do envio) é coberta na integração
// (`token-expiry.test.ts`).
import { describe, expect, it } from 'vitest';
import { isSessionRejected } from '../../supabase/functions/_shared/session';

describe('isSessionRejected', () => {
  it('reconhece JWT inválido, ausente e vencido', () => {
    for (const code of ['PGRST301', 'PGRST302', 'PGRST303']) expect(isSessionRejected(code)).toBe(true);
  });

  it('não confunde outros erros com sessão recusada', () => {
    for (const code of ['42501', 'PGRST116', 'PGRST300', 'PT404', '08007', '', undefined, null]) {
      expect(isSessionRejected(code)).toBe(false);
    }
  });
});
