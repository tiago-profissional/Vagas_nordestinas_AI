"""Schemas Pydantic para filtros, dados de currículo, vagas e respostas da API.

TODO: declare enums para modalidade (`remoto`, `hibrido`, `presencial`,
`nao_informado`), senioridade (`junior`, `pleno`, `senior`,
`nao_informado`) e contrato (`clt`, `pj`, `estagio`, `nao_informado`).

TODO: declare `Job` com id, título, empresa, cidade, estado, área, modalidade,
senioridade, contrato, skills, descrição e URL opcional. Declare `JobFilters`
com busca, área, localização, modalidade, senioridade, contrato e ordenação.
Use validação Pydantic para recusar valores de filtro desconhecidos.

TODO: declare o resumo/perfil `Resume` ou `ResumeSummary` com skills, experiência
e localização; inclua modelos auxiliares de análise salva e de vaga ranqueada
(score, matched e missing).

TODO: mantenha os schemas do endpoint legado `POST /match`: componentes
semantic, skills, experience, seniority e location limitados a [0, 1], e
resposta com score e pesos.

TODO: para `POST /ai/match/top5`, modele requisição com `resume_id` ou texto do
currículo (tamanho máximo), além de busca, área, localização, modalidade,
senioridade e contrato; modele resposta com até cinco vagas ranqueadas e origem
do embedding.

TODO: para `POST /ai/match/{job_id}/explain`, modele a requisição de currículo e
a resposta Structured Outputs com score, matched_skills e missing_gaps. Cada
evidência deve conter skill, trecho literal do currículo, origem do trecho,
trecho literal da vaga e origem do trecho. Não permita que o modelo devolva
campos sem validação.
"""
