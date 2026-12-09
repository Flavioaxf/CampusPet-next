// CI: dá ao stack local descartável do runner a identidade do Supabase de testes (projeto
// campuspet-next-iso, portas 553xx) antes de `supabase start`, para que a proteção do reset o reconheça
// pela identificação positiva, como no computador. Só roda no GitHub Actions: no computador, a
// configuração versionada não deve ser alterada (lá a identidade vem da cópia isolada .claude/iso).
import { readFileSync, writeFileSync } from 'node:fs';
import { toTestIdentity } from '../../tests/support/test-identity.ts';

if (process.env.GITHUB_ACTIONS !== 'true') {
  console.error('identidade-de-teste: uso exclusivo do CI; nada foi alterado.');
  process.exit(1);
}
const file = 'supabase/config.jsonc';
writeFileSync(file, toTestIdentity(readFileSync(file, 'utf8')));
console.log('identidade-de-teste: projeto campuspet-next-iso, API 55321, banco 55322.');
