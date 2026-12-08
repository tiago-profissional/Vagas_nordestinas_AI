"""Acesso ao MySQL para vagas, áreas e currículo persistido.

TODO: consulte o schema de `github_jobs` para descobrir campos de atividade,
datas e URL. A tabela usada hoje possui `posted_at`, `collected_at` e `url`;
considere ativa somente a vaga cuja data de publicação/coleta mais recente
esteja nos últimos 45 dias e cuja URL não seja nula/vazia e use HTTP ou HTTPS.
Se o schema não tiver coluna de data ou URL, não trate todas as linhas como
ativas por padrão.

TODO: centralize essa condição SQL e aplique-a em todas as consultas de vagas:
listagem, busca por ID, filtros do Top 5 e explicação. Se houver `status`,
`is_active` ou coluna equivalente, exclua estados fechados/expirados. Use
`UTC_TIMESTAMP()` e a janela de 45 dias na própria consulta SQL.

TODO: implemente listagem ordenada por data e busca por ID numérico. Converta
linhas para o schema `Job`, normalize skills JSON/texto e limite a descrição
para cards sem cortar a descrição usada na explicação. Retorne áreas válidas
para os filtros.

TODO: no Top 5, monte primeiro a consulta SQL com os filtros de área,
localização, modalidade, senioridade, contrato e texto. Só envie as linhas já
filtradas para `embeddings.py`; não carregue todas as vagas para depois filtrar
vetorialmente.

TODO: leia/escreva o currículo na tabela de usuário selecionada por
`RESUME_TABLE` (apenas valores fixos permitidos) e a análise completa em
`curriculos`. Use `DEMO_USER_ID` quando aplicável, placeholders SQL e retorno
explícito quando usuário/vaga não existir.
"""
