#!/bin/bash
# Desmonta tudo: cópia do código, banco e usuário temporários, arquivo de senha e arquivos de teste.
REPO="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
WT="$REPO/../.wt-teste"
[ -d "$WT/node_modules" ] && cmd //c rmdir "$(cygpath -w "$WT/node_modules")"
git -C "$REPO" worktree remove --force "$WT" 2>/dev/null; git -C "$REPO" worktree prune
"${MYSQL_BIN:-C:/xampp/mysql/bin/mysql.exe}" -uroot -e "DROP DATABASE IF EXISTS tmp_vn_teste; DROP USER IF EXISTS 'vn_teste'@'localhost';"
rm -rf "$REPO/../.wt-teste.env" "$REPO/../.wt-teste-storage"
echo "Ambiente de teste removido."
