// Desempenho da busca com 5.000 vagas fictícias. SÓ no banco temporário.
// Mede busca, filtros, paginação e a comparação; confere as contagens.
// Além das 5.000 vagas coletadas, entram RECRUITERS vagas de recrutadores (padrão 200),
// porque a busca junta as duas tabelas. RECRUITERS=0 mede só a tabela jobs.
// Uso, com o servidor isolado no ar: node scripts/tests/perf-vagas.mjs
// LIMIT_MS muda o que conta como lento (padrão 500).
import { execFileSync } from "node:child_process";
import { performance } from "node:perf_hooks";

import { call, check, signup, sql, summary, waitServer } from "./helpers.mjs";
import { userWithResume, PROFILE } from "./fase31.mjs";

const TOTAL = 5000;
const LIMIT_MS = Number(process.env.LIMIT_MS) || 500;
const RUNS = 12;
const RECRUITERS = process.env.RECRUITERS === undefined ? 200 : Number(process.env.RECRUITERS);

// Gerador com semente fixa: a mesma massa a cada rodada.
let seed = 1234;
const random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (list) => list[Math.floor(random() * list.length)];
const maybe = (share, list) => (random() < share ? pick(list) : null);

const JOBS = ["Vendedor", "Enfermeiro", "Motorista", "Cozinheiro", "Pedreiro", "Professor", "Auxiliar Administrativo",
  "Desenvolvedor", "Recepcionista", "Eletricista", "Atendente", "Contador", "Designer", "Técnico de Internet",
  "Enfermeiro de Internação", "Analista de Logística", "Porteiro", "Farmacêutico", "Mecânico", "Operador de Caixa"];
const AREAS = ["Vendas", "Saúde", "Transporte", "Alimentação", "Construção", "Educação", "Administrativo", "Tecnologia", "Indústria", "Serviços"];
const PLACES = [["Recife", "Pernambuco"], ["Fortaleza", "Ceará"], ["Salvador", "Bahia"], ["Natal", "Rio Grande do Norte"],
  ["João Pessoa", "Paraíba"], ["Maceió", "Alagoas"], ["Aracaju", "Sergipe"], ["Teresina", "Piauí"], ["São Luís", "Maranhão"], ["São Paulo", "São Paulo"]];
const WORDS = ["atendimento", "equipe", "experiência", "organização", "cliente", "relatórios", "rotina", "segurança", "planejamento",
  "comunicação", "Excel", "estoque", "vendas", "limpeza", "manutenção", "agenda", "qualidade", "prazos", "documentos", "treinamento"];

const text = (value) => (value === null ? "NULL" : `'${String(value).replace(/['\\]/g, "")}'`);
const description = () => Array.from({ length: 60 + Math.floor(random() * 340) }, () => pick(WORDS)).join(" ");

function row(index) {
  const level = random() < 0.08 ? pick([" Júnior", " Pleno", " Sênior", " - Estágio"]) : "";
  const [city, state] = pick(PLACES);
  const salary = random() < 0.2 ? 1500 + Math.floor(random() * 80) * 100 : null;
  return `('${pick(["PERF-A", "PERF-B", "PERF-C"])}','https://example.com/v/${index}',${text(pick(JOBS) + level)},${text(`Empresa ${Math.floor(random() * 400)}`)},` +
    `${text(description())},${text(maybe(0.25, ["remote", "onsite", "hybrid"]))},${text(maybe(0.25, ["intern", "junior", "mid_level", "senior"]))},` +
    `${text(maybe(0.25, ["full_time", "part_time", "clt", "pj", "internship"]))},${text(city)},${text(state)},${salary ?? "NULL"},${salary ? salary + 800 : "NULL"},` +
    `NOW() - INTERVAL ${Math.floor(random() * 90)} DAY,${text(maybe(0.9, AREAS))})`;
}

function load(statement) {
  execFileSync(process.env.MYSQL_BIN || "C:/xampp/mysql/bin/mysql.exe", ["-uroot", "--default-character-set=utf8mb4", "tmp_vn_teste"], { input: statement });
}

await waitServer();
sql("DELETE FROM jobs"); // banco descartável: só as 5.000 desta medição
// Blocos de 100: o MariaDB do XAMPP aceita no máximo 1 MB por comando.
for (let start = 0; start < TOTAL; start += 100) {
  load(`INSERT INTO jobs (source,source_url,title,company,description,work_mode,seniority,employment_type,city,state,salary_min,salary_max,published_at,category)
        VALUES ${Array.from({ length: 100 }, (_, i) => row(start + i)).join(",")};`);
}
sql("ANALYZE TABLE jobs");

// Vagas de recrutadores (employer_jobs): sempre com modalidade, algumas sem link.
sql("DELETE FROM employer_jobs");
if (RECRUITERS > 0) {
  const owner = await signup("perf-recrutador");
  const recruiterRow = () => {
    const [city, state] = pick(PLACES);
    const salary = random() < 0.3 ? 1500 + Math.floor(random() * 80) * 100 : null;
    return `(${Number(owner.id)},${text(pick(JOBS))},${text(`Recrutador ${Math.floor(random() * 40)}`)},${text(city)},'${state.slice(0, 2).toUpperCase()}',` +
      `'${pick(["remote", "onsite", "hybrid"])}',${text(pick(["full_time", "part_time", "clt", "pj", "internship"]))},${salary ?? "NULL"},${salary ? salary + 800 : "NULL"},` +
      `${text(description())},${random() < 0.7 ? "'https://example.com/r'" : "NULL"},NOW() - INTERVAL ${Math.floor(random() * 90)} DAY)`;
  };
  for (let start = 0; start < RECRUITERS; start += 100) {
    load(`INSERT INTO employer_jobs (user_id,title,company,city,state,work_mode,employment_type,salary_min,salary_max,description,url,created_at)
          VALUES ${Array.from({ length: Math.min(100, RECRUITERS - start) }, recruiterRow).join(",")};`);
  }
  sql("ANALYZE TABLE employer_jobs");
}

const n = (where) => Number(sql(`SELECT COUNT(*) FROM jobs${where ? ` WHERE ${where}` : ""}`));
const r = (where) => Number(sql(`SELECT COUNT(*) FROM employer_jobs WHERE status='Ativa'${where ? ` AND ${where}` : ""}`));
console.log(`Vagas coletadas: ${n()}; de recrutadores: ${r()}. Sem modalidade: ${n("work_mode IS NULL")}, sem nível no campo: ${n("seniority IS NULL")}, sem contrato: ${n("employment_type IS NULL")}.`);
console.log(`Tamanho da tabela: ${sql("SELECT ROUND((data_length+index_length)/1048576,1) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='jobs'")} MB\n`);

const get = (query) => call(null, "GET", `/portal/api/database-jobs?${query}`);
await get(""); // aquece o servidor e o cache das opções de filtro

async function measure(name, run, limit = LIMIT_MS) {
  const times = [];
  let last;
  for (let i = 0; i < RUNS; i++) {
    const started = performance.now();
    last = await run();
    times.push(performance.now() - started);
    if (last.status !== 200) break;
  }
  times.sort((a, b) => a - b);
  const median = Math.round(times[Math.floor(times.length / 2)]);
  const worst = Math.round(times.at(-1));
  const total = last.data?.totalCount ?? last.data?.jobs?.length;
  check(`${name}: mediana ${median} ms, pior ${worst} ms, ${total} resultado(s)`, last.status === 200 && median <= limit, last.status);
}

const SCENARIOS = [
  ["lista sem filtro", ""],
  ["busca por palavra", "search=vendedor"],
  ["busca sem resultado", "search=astronauta"],
  ["busca por local", "location=recife"],
  ["modalidade (com não informadas)", "mode=remote"],
  ["modalidade (só informadas)", "mode=remote&modeUnknown=0"],
  ["nível (com não informadas)", "seniority=junior"],
  ["nível (só informadas)", "seniority=junior&seniorityUnknown=0"],
  ["contrato (com não informadas)", "employmentType=clt"],
  ["contrato (só informadas)", "employmentType=clt&contractUnknown=0"],
  ["área", `area=${encodeURIComponent("Saúde")}`],
  ["estado", "state=PB"],
  ["período de 7 dias", "period=7"],
  ["salário mínimo", "minSalary=3000"],
  ["ordenar por salário", "sort=salary"],
  ["relevância", "search=enfermeiro&sort=relevance"],
  ["tudo junto", `search=a&state=PE&mode=onsite&seniority=pleno&employmentType=clt&area=Vendas&period=30&sort=relevance`],
  ["página 2", "page=2"],
  ["página do meio", "page=84"],
  ["última página", "page=167"],
  ["última página com os três filtros", "mode=remote&seniority=junior&employmentType=clt&page=60"],
];
for (const [name, query] of SCENARIOS) await measure(name, () => get(query));

// Contagens conferidas direto no banco.
const count = async (query) => (await get(query)).data.totalCount;
check("lista sem filtro soma as duas origens", (await count("")) === n() + r());
check("modalidade soma informadas e não informadas", (await count("mode=remote")) === n("work_mode = 'remote' OR work_mode IS NULL") + r("work_mode = 'remote'"));
check("modalidade só informadas", (await count("mode=remote&modeUnknown=0")) === n("work_mode = 'remote'") + r("work_mode = 'remote'"));
check("contrato soma informadas e não informadas", (await count("employmentType=clt")) === n("employment_type = 'clt' OR employment_type IS NULL") + r("employment_type = 'clt'"));
check("fonte Recrutador traz só as de recrutadores", (await count("source=Recrutador")) === r());

// Paginação: percorrer tudo não repete nem perde vaga.
for (const query of ["", "mode=hybrid&employmentType=pj", "sort=salary"]) {
  const first = (await get(query)).data;
  const seen = new Set(first.jobs.map((j) => j.id));
  let listed = first.jobs.length;
  for (let page = 2; page <= first.totalPages; page++) {
    const { jobs } = (await get(`${query}&page=${page}`)).data;
    listed += jobs.length;
    for (const job of jobs) seen.add(job.id);
  }
  check(`paginação completa (${query || "sem filtro"}): ${first.totalPages} páginas, ${seen.size} de ${first.totalCount}, sem repetir`,
    listed === first.totalCount && seen.size === first.totalCount);
}

// Vários acessos ao mesmo tempo (o pool tem 5 conexões).
const started = performance.now();
const burst = await Promise.all(Array.from({ length: 25 }, (_, i) => get(SCENARIOS[i % SCENARIOS.length][1])));
const elapsed = Math.round(performance.now() - started);
check(`25 buscas ao mesmo tempo: ${elapsed} ms no total`, burst.every((r) => r.status === 200) && elapsed <= LIMIT_MS * 6);

// Comparação com currículo, pior caso (15 habilidades). Só informa o tempo, sem
// limite: ordenar por habilidade lê o texto de todas as vagas (LIKE '%termo%'),
// e índice comum não acelera isso.
const user = await userWithResume("perf");
const profile = JSON.stringify({ ...PROFILE, skills: WORDS.slice(0, 15) });
sql(`UPDATE portal_resumes SET confirmed_json='${profile}' WHERE id=${user.resumeId}`);
for (const [name, query] of [["comparação (15 habilidades)", ""], ["comparação com os três filtros", "mode=remoto&seniority=junior&contract=clt"]]) {
  await measure(`${name} [informativo]`, () => call(user.cookie, "GET", `/api/compare?${query}`), Infinity);
}
summary();
