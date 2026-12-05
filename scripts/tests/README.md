# Testes de API (ambiente isolado)

Os testes `card-*.mjs` gravam dados, por isso **nunca** rodam na porta 3000 (que usa o banco de produção).

1. Pré-requisitos: XAMPP com MariaDB ligado, `node_modules` instalado e pelo menos 3 GB livres no disco.
2. Montar: `bash scripts/tests/env-up.sh` cria o banco `tmp_vn_teste` (senha aleatória, não impressa), aplica as migrations e cria a cópia do código em `../.wt-teste`.
3. Subir: `bash scripts/tests/env-run.sh` (terminal à parte) roda o Next na porta 3155 com o banco temporário.
4. Rodar um card: `node scripts/tests/card-56.mjs` (cada script recusa qualquer endereço que não seja `127.0.0.1:3155`).
5. Rodar todos: `for f in scripts/tests/card-*.mjs; do node "$f"; done`.
6. Cada script imprime `PASSOU`/`FALHOU` por caso e no fim `N de N passaram`.
7. Testes de funções puras (sem servidor): `node scripts/tests/unit-*.mjs`.
8. Desmontar: pare o servidor (Ctrl+C) e rode `bash scripts/tests/env-down.sh`.
9. As contas criadas usam e-mail `@example.com` e somem junto com o banco temporário.
10. Para testar outro card, desmonte, troque de branch e monte de novo (a cópia usa o commit atual).
