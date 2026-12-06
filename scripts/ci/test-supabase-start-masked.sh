#!/usr/bin/env bash
# Verifica, sem Docker nem rede, que supabase-start-masked.sh não exibe chaves.
# Um CLI falso imprime valores gerados nesta execução (fictícios) em formatos iguais aos do Supabase CLI.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

rand() { od -An -N"$1" -tx1 /dev/urandom | tr -d ' \n'; }
b64() { rand "$1" | tr '0-9' 'g-p'; }
export FAKE_PUB="sb_publishable_$(rand 12)"
export FAKE_SECRET="sb_secret_$(rand 12)"
export FAKE_JWT="eyJ$(b64 12).eyJ$(b64 16).$(b64 16)"
export FAKE_JWT_SECRET="fake-jwt-secret-$(rand 16)"
export FAKE_S3_ID="$(rand 16)"
export FAKE_S3_SECRET="$(rand 32)"
export FAKE_DB_PASS="$(rand 8)"

cat >"$work/fake-supabase" <<'EOF'
#!/usr/bin/env bash
case "$1" in
  start)
    cat <<OUT
Started supabase local development setup.
╭──────────────────────────────────────╮
│ 🔑 Authentication Keys               │
├─────────────┬────────────────────────┤
│ Publishable │ $FAKE_PUB │
│ Secret      │ $FAKE_SECRET │
╰─────────────┴────────────────────────╯
│ Access Key │ $FAKE_S3_ID │
│ Secret Key │ $FAKE_S3_SECRET │
│ Region     │ local │
DB_URL: postgresql://postgres:$FAKE_DB_PASS@127.0.0.1:54322/postgres
anon key: $FAKE_JWT
JWT_SECRET=$FAKE_JWT_SECRET
OUT
    [ "${FAKE_START_FAIL:-0}" = "1" ] && { echo "failed to start: container unhealthy" >&2; exit 1; }
    exit 0 ;;
  status)
    [ "${FAKE_STATUS_FAIL:-0}" = "1" ] && exit 1
    cat <<OUT
API_URL="http://127.0.0.1:54321"
ANON_KEY="$FAKE_JWT"
DB_URL="postgresql://postgres:$FAKE_DB_PASS@127.0.0.1:54322/postgres"
JWT_SECRET="$FAKE_JWT_SECRET"
PUBLISHABLE_KEY="$FAKE_PUB"
S3_PROTOCOL_ACCESS_KEY_ID="$FAKE_S3_ID"
S3_PROTOCOL_ACCESS_KEY_SECRET="$FAKE_S3_SECRET"
SECRET_KEY="$FAKE_SECRET"
SERVICE_ROLE_KEY="$FAKE_JWT"
OUT
    exit 0 ;;
esac
exit 2
EOF
chmod +x "$work/fake-supabase"
export SUPABASE_CLI="$work/fake-supabase"

values=("$FAKE_PUB" "$FAKE_SECRET" "$FAKE_JWT" "$FAKE_JWT_SECRET" "$FAKE_S3_ID" "$FAKE_S3_SECRET" "$FAKE_DB_PASS")
fail=0

# Simula a visão do registro do Actions: linhas ::add-mask:: são consumidas pelo runner e não aparecem.
check() {
  local name="$1" expected_exit="$2" out code=0 masks
  out="$(GITHUB_ACTIONS=true bash "$here/supabase-start-masked.sh" 2>&1)" || code=$?
  masks="$(grep -c '^::add-mask::' <<<"$out" || true)"
  local visible
  visible="$(grep -v '^::add-mask::' <<<"$out" || true)"
  local leaked=0 v
  for v in "${values[@]}"; do
    if grep -qF -- "$v" <<<"$visible"; then leaked=$((leaked + 1)); fi
  done
  local ok=1
  [ "$code" -eq "$expected_exit" ] || ok=0
  [ "$leaked" -eq 0 ] || ok=0
  echo "$name: saída=$code (esperada $expected_exit), máscaras=$masks, valores visíveis=$leaked -> $([ $ok -eq 1 ] && echo OK || echo FALHA)"
  [ $ok -eq 1 ] || fail=1
  LAST_MASKS="$masks"
}

check "início bem-sucedido" 0
[ "$LAST_MASKS" -ge 6 ] || { echo "início bem-sucedido: máscaras insuficientes"; fail=1; }

FAKE_START_FAIL=1 check "início com falha" 1
[ "$LAST_MASKS" -ge 6 ] || { echo "início com falha: máscaras insuficientes"; fail=1; }

# Pior caso: falha no início e sem status disponível; só a remoção por padrão protege.
FAKE_START_FAIL=1 FAKE_STATUS_FAIL=1 check "início e status com falha" 1

FAKE_STATUS_FAIL=1 check "status indisponível após início" 1

# Fora do Actions: nenhuma linha de máscara (que conteria os valores) é emitida.
out="$(GITHUB_ACTIONS= bash "$here/supabase-start-masked.sh" 2>&1)"
leaked=0
for v in "${values[@]}"; do grep -qF -- "$v" <<<"$out" && leaked=$((leaked + 1)); done
echo "fora do Actions: valores visíveis=$leaked -> $([ $leaked -eq 0 ] && echo OK || echo FALHA)"
[ $leaked -eq 0 ] || fail=1

exit $fail
