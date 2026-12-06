#!/usr/bin/env bash
# Inicia o stack local e efêmero do Supabase no CI sem expor chaves nos registros.
#
# 1. A saída de `supabase start`, que lista as chaves, vai para um arquivo temporário e não é exibida.
# 2. Antes de qualquer outra saída, cada valor sensível de `supabase status -o env` é registrado
#    com `::add-mask::`; o GitHub Actions passa a substituí-lo por *** em todas as etapas seguintes do job
#    (inclusive mensagens de erro de testes que falharem).
# 3. Se o início falhar, a saída é exibida somente depois do mascaramento e com as chaves removidas por padrão.
#
# Uso: scripts/ci/supabase-start-masked.sh [argumentos de `supabase start`]
# Fora do GitHub Actions o script não emite comandos de mascaramento e nunca exibe valores.
set -euo pipefail

SUPABASE="${SUPABASE_CLI:-npx supabase}"
log="$(mktemp)"
trap 'rm -f "$log"' EXIT

# Remove chaves de um texto pelos formatos conhecidos (defesa adicional ao mascaramento).
redact() {
  LC_ALL=C.UTF-8 sed -E \
    -e 's/sb_(secret|publishable)_[A-Za-z0-9_-]+/sb_\1_[REDACTED]/g' \
    -e 's/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+/[REDACTED_JWT]/g' \
    -e 's#(postgres(ql)?://[^:/@[:space:]]+:)[^@[:space:]]+@#\1[REDACTED]@#g' \
    -e 's/^([^│|]*[│|][[:space:]]*[^│|]*(key|secret|token|password)[^│|]*[│|][[:space:]]*)[^[:space:]│|]+/\1[REDACTED]/I' \
    -e 's/^([[:space:]]*[A-Z0-9_]*(KEY|SECRET|TOKEN|PASSWORD)[A-Z0-9_]*[[:space:]]*[=:][[:space:]]*"?)[^"[:space:]]+/\1[REDACTED]/'
}

# Registra no Actions a máscara de cada valor sensível informado por `supabase status -o env`.
mask_status() {
  local status line name value count=0
  status="$($SUPABASE status -o env 2>/dev/null)" || return 1
  while IFS= read -r line; do
    [[ $line =~ ^([A-Z0-9_]+)=(.*)$ ]] || continue
    name="${BASH_REMATCH[1]}"
    value="${BASH_REMATCH[2]}"
    value="${value#\"}"
    value="${value%\"}"
    case "$name" in
      *KEY* | *SECRET* | *TOKEN* | *PASSWORD* | DB_URL) ;;
      *) continue ;;
    esac
    [ "${#value}" -ge 8 ] || continue
    if [ "${GITHUB_ACTIONS:-}" = "true" ]; then
      printf '::add-mask::%s\n' "$value"
    fi
    count=$((count + 1))
  done <<<"$status"
  echo "Valores sensíveis do stack local mascarados: $count."
  [ "$count" -gt 0 ]
}

started=0
$SUPABASE start "$@" >"$log" 2>&1 && started=1

masked=0
mask_status && masked=1

if [ "$started" -ne 1 ]; then
  echo "::error::Falha ao iniciar o stack local do Supabase. Saída com chaves removidas:"
  redact <"$log"
  exit 1
fi

if [ "$masked" -ne 1 ]; then
  echo "::error::Stack iniciado, mas não foi possível obter as chaves para mascará-las; execução interrompida."
  exit 1
fi

echo "Stack local do Supabase iniciado (saída de 'supabase start' omitida para não exibir chaves)."
