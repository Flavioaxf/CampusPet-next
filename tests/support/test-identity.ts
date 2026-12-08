// Identidade do stack de testes (proteção do reset). O reset dos testes só é liberado para o projeto
// `campuspet-next-iso` com API 55321 e banco 55322 (tests/support/reset-guard.ts). No computador, essa
// identidade vem da cópia isolada (.claude/iso); no CI, o runner aplica esta mesma transformação à
// configuração do checkout antes de `supabase start`. A configuração versionada não muda.

export const TEST_PROJECT_ID = 'campuspet-next-iso';
export const TEST_API_URL = 'http://127.0.0.1:55321';

/** Troca projeto e portas 543xx por 553xx; a função de fotos passa a anunciar a API nova. */
export function toTestIdentity(config: string): string {
  let out = config.replace(/"project_id":\s*"campuspet-next"/, `"project_id": "${TEST_PROJECT_ID}"`);
  out = out.replace(/\b543(\d\d)\b/g, '553$1');
  out = out.replace('"inspector_port": 8083', '"inspector_port": 8093');
  out = out.replace(
    /"edge_runtime": \{/,
    `"edge_runtime": {\n    "secrets": {\n      "APP_PUBLIC_API_URL": "${TEST_API_URL}"\n    },`,
  );
  if (!out.includes(`"project_id": "${TEST_PROJECT_ID}"`) || /\b543\d\d\b/.test(out) || !out.includes(TEST_API_URL)) {
    throw new Error('Identidade de teste não aplicada: project_id, portas ou API não foram trocados.');
  }
  return out;
}
