// `npm run test:db`: o reset antes do pgTAP passa pela mesma proteção da preparação dos testes.
// Só zera o banco quando o destino efetivo é comprovadamente o Supabase de testes (isolado).
import { execSync } from 'node:child_process';
import { assertResetAllowed, readResetTarget } from '../../tests/support/reset-guard.ts';

try {
  assertResetAllowed(readResetTarget());
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
execSync('npx supabase db reset --local', { stdio: 'inherit' });
