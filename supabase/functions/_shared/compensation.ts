// Decisão de compensação do envio de foto (Storage e banco não compartilham transação).
// O objeto só é removido quando o erro do registro comprova que a transação foi recusada pela
// própria validação do banco. Erros de transporte, de resolução desconhecida (p. ex. 08007) ou
// códigos não reconhecidos são ambíguos: o objeto fica para a limpeza de órfãos com revalidação.
const REJECTED_SQLSTATES = new Set([
  '42501', // not_authenticated / not_authorized
  '22023', // invalid_* (validação de parâmetros)
  'PT404', // animal_not_found
  'PT409', // animal_archived
  '23505', // unique_violation (caminho já registrado)
  '23514', // check_violation
]);

export function shouldRemoveAfterRegisterError(code: string | undefined | null): boolean {
  return typeof code === 'string' && REJECTED_SQLSTATES.has(code);
}
