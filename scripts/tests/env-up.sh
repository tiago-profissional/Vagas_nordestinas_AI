#!/bin/bash
# Monta o ambiente ISOLADO de teste:
#  - banco temporário tmp_vn_teste no MariaDB do XAMPP, com usuário próprio
#    e senha aleatória gerada agora (não é impressa nem versionada);
#  - as tabelas base (users, jobs, tickets) e todas as migrations;
#  - uma cópia do código (git worktree do commit atual) em ../.wt-teste,
#    sem o .env.local, ou seja, sem nenhuma credencial de produção.
# Uso: bash scripts/tests/env-up.sh   (depois: bash scripts/tests/env-run.sh)
set -euo pipefail
REPO="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
WT="$REPO/../.wt-teste"
ENV_FILE="$REPO/../.wt-teste.env"
MYSQL="${MYSQL_BIN:-C:/xampp/mysql/bin/mysql.exe}"
DB=tmp_vn_teste
M() { "$MYSQL" -uroot --default-character-set=utf8mb4 "$@"; }

free_mb=$(df -m "$REPO" | awk 'NR==2 {print $4}')
if [ "$free_mb" -lt 3000 ]; then
  echo "Pouco espaço em disco (${free_mb} MB). Libere pelo menos 3 GB antes de montar o ambiente."; exit 1
fi

PW=$(node -e "console.log(require('crypto').randomBytes(18).toString('hex'))")
M -e "DROP DATABASE IF EXISTS $DB; CREATE DATABASE $DB CHARACTER SET utf8mb4;
      DROP USER IF EXISTS 'vn_teste'@'localhost';
      CREATE USER 'vn_teste'@'localhost' IDENTIFIED BY '$PW';
      GRANT ALL ON $DB.* TO 'vn_teste'@'localhost';"
M "$DB" < "$REPO/scripts/tests/base-schema.sql"

# Migrations do commit atual + o lote da Fase 1 (que vive na branch db/fase1-migrations).
TMP_MIG="$(mktemp -d)"
cp "$REPO"/database/migrations/*.sql "$TMP_MIG"/
LOTE=database/migrations/2026-12-05-fase1-lote-55-54-56-57-77.sql
[ -f "$TMP_MIG/$(basename $LOTE)" ] || git -C "$REPO" show "db/fase1-migrations:$LOTE" > "$TMP_MIG/$(basename $LOTE)" 2>/dev/null || true
for f in $(ls "$TMP_MIG"/*.sql | sort); do M "$DB" < "$f" > /dev/null; done
rm -rf "$TMP_MIG"

git -C "$REPO" worktree add --detach "$WT" HEAD > /dev/null
WIN_WT="$(cygpath -w "$WT")"; WIN_NM="$(cygpath -w "$REPO/node_modules")"
powershell -NoProfile -Command "New-Item -ItemType Junction -Path '$WIN_WT\\node_modules' -Target '$WIN_NM' | Out-Null"

SECRET=$(node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))")
umask 077
cat > "$ENV_FILE" <<ENV
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=vn_teste
DB_PASSWORD=$PW
DB_NAME=$DB
DB_SSL=false
APP_URL=https://vagasnordestinas.com
AUTH_SESSION_SECRET=$SECRET
TRUST_PROXY=true
GOOGLE_CLIENT_ID=cliente-ficticio-de-teste
GOOGLE_CLIENT_SECRET=valor-ficticio-sem-uso
RESUME_STORAGE_DIR=$(cygpath -m "$REPO/../.wt-teste-storage")
ENV
echo "Ambiente pronto em $(git -C "$WT" log --oneline -1). Agora: bash scripts/tests/env-run.sh"
