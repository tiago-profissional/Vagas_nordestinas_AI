// Empresa e membros: regras puras (papéis, acesso a vagas, domínio, validação, condição pública).
import "./ts-hooks.mjs";
const R = await import("../../app/lib/company-rules.ts");

let ok = 0, fail = 0;
const check = (n, c, extra = "") => { if (c) ok++; else fail++; console.log(`${c ? "PASSOU" : "FALHOU"}  ${n}${c ? "" : `  (${extra})`}`); };

// ---- Acesso às vagas
const dono = { company_id: 7, role: "owner" }, membro = { company_id: 7, role: "recruiter" }, outra = { company_id: 8, role: "owner" };
const me = { id: 1 };
const jobEmpresa = { user_id: 1, company_id: 7 }, jobAvulsa = { user_id: 1, company_id: null };
check("vaga da empresa: o dono da empresa gerencia", R.canManageJob(me, jobEmpresa, dono));
check("vaga da empresa: o recrutador da empresa gerencia", R.canManageJob({ id: 2 }, jobEmpresa, membro));
check("vaga da empresa: membro de OUTRA empresa não gerencia", !R.canManageJob({ id: 3 }, jobEmpresa, outra));
check("vaga da empresa: quem não tem empresa não gerencia", !R.canManageJob({ id: 3 }, jobEmpresa, null));
check("vaga da empresa: o responsável (user_id) que SAIU não gerencia mais", !R.canManageJob(me, jobEmpresa, null));
check("vaga da empresa: o responsável que foi para outra empresa não gerencia", !R.canManageJob(me, jobEmpresa, outra));
check("vaga avulsa: só o responsável gerencia", R.canManageJob(me, jobAvulsa, null) && !R.canManageJob({ id: 2 }, jobAvulsa, null));
check("vaga avulsa: membro de empresa que não é o responsável não gerencia", !R.canManageJob({ id: 2 }, jobAvulsa, membro));
check("vaga avulsa: o responsável gerencia mesmo estando em uma empresa", R.canManageJob(me, jobAvulsa, dono));
check("admin muda o status de qualquer vaga", R.canChangeJobStatus({ id: 9, role: "admin" }, jobEmpresa, null) && R.canChangeJobStatus({ id: 9, role: "admin" }, jobAvulsa, null));
check("admin não ganha acesso de gerenciar (editar) por ser admin", !R.canManageJob({ id: 9, role: "admin" }, jobEmpresa, null));
check("recrutador de outra empresa não muda o status", !R.canChangeJobStatus({ id: 3, role: "recruiter" }, jobEmpresa, outra));
check("company_id indefinido (coluna ausente) conta como avulsa", R.canManageJob(me, { user_id: 1, company_id: undefined }, null));

// ---- Papéis
check("só o dono edita a empresa", R.canEditCompany(dono) && !R.canEditCompany(membro) && !R.canEditCompany(null));
check("só o recrutador sai direto; o dono precisa transferir", R.canLeaveCompany(membro) && !R.canLeaveCompany(dono) && !R.canLeaveCompany(null));
check("papéis válidos", R.parseCompanyRole("owner") === "owner" && R.parseCompanyRole("recruiter") === "recruiter" && R.parseCompanyRole("admin") === null && R.parseCompanyRole("OWNER") === null && R.parseCompanyRole(undefined) === null);
check("status da empresa", R.COMPANY_STATUS.active === "Ativa" && R.COMPANY_STATUS.inactive === "Inativa");

// ---- Próximo dono
const members = [{ id: 3, user_id: 30, joined_at: 300 }, { id: 1, user_id: 10, joined_at: 100 }, { id: 2, user_id: 20, joined_at: 200 }, { id: 4, user_id: 40, joined_at: 200 }];
check("próximo dono: o mais antigo que não é quem sai", R.pickNextOwner(members, 10)?.user_id === 20);
check("próximo dono: empate de data desempata pelo id", R.pickNextOwner(members.filter((m) => m.user_id !== 20), 10)?.user_id === 40);
check("próximo dono: ninguém além de quem sai -> null", R.pickNextOwner([{ id: 1, user_id: 10, joined_at: 1 }], 10) === null && R.pickNextOwner([], 1) === null);
check("próximo dono: não altera a lista recebida", members[0].user_id === 30);

// ---- Domínio
const dom = (v) => { const r = R.normalizeDomain(v); return r.ok ? r.value : "ERRO"; };
check("domínio: vazio, nulo e espaços viram null", dom("") === null && dom(null) === null && dom(undefined) === null && dom("   ") === null);
check("domínio: tira protocolo, www, caminho, porta e maiúsculas", dom("https://www.Exemplo.com.br/vagas?x=1") === "exemplo.com.br" && dom("HTTP://EXEMPLO.COM:8080/") === "exemplo.com" && dom("exemplo.com.br") === "exemplo.com.br" && dom("  www.exemplo.com.br.  ") === "exemplo.com.br");
check("domínio: subdomínio é mantido", dom("vagas.exemplo.com.br") === "vagas.exemplo.com.br");
check("domínio: acento vira punycode", dom("empresá.com.br") === "xn--empres-uta.com.br", dom("empresá.com.br"));
for (const bad of ["localhost", "exemplo", "192.168.0.1", "exemplo..com", "-exemplo.com", "exemplo-.com", "exemplo.c", "exemplo.123", "javascript:alert(1)", "ftp://exemplo.com", "http://user:senha@exemplo.com", "exemplo com", "a".repeat(64) + ".com", "exe_mplo.com", "<script>.com", "exemplo.com\n.evil.com", 123, {}, []]) {
  check(`domínio inválido: ${JSON.stringify(bad).slice(0, 40)}`, dom(bad) === "ERRO", String(dom(bad)));
}
check("domínio muito longo é recusado", dom(`${"a".repeat(60)}.${"b".repeat(60)}.${"c".repeat(60)}.${"d".repeat(60)}.com`) === "ERRO");

// ---- Dados da empresa
const val = (v, e) => R.validateCompanyInput(v, e);
let r = val({ name: "  Empresa   Boa  ", domain: "https://www.empresa.com.br", description: " Fazemos coisas. " });
check("empresa válida: nome sem espaços repetidos, domínio e descrição limpos", r.ok && r.value.name === "Empresa Boa" && r.value.domain === "empresa.com.br" && r.value.description === "Fazemos coisas.");
check("empresa só com nome vale (domínio nulo, descrição vazia)", (r = val({ name: "AB" })).ok && r.value.domain === null && r.value.description === "");
for (const [name, body] of [["sem nome", {}], ["nome de 1 letra", { name: "A" }], ["nome só com espaços", { name: "   " }], ["nome de 151", { name: "x".repeat(151) }], ["nome numérico", { name: 5 }], ["nome com caractere de controle", { name: "Ab\u0000c" }], ["descrição de 2001", { name: "Ab", description: "x".repeat(2001) }], ["descrição numérica", { name: "Ab", description: 5 }], ["domínio inválido", { name: "Ab", domain: "localhost" }], ["corpo lista", []], ["corpo nulo", null], ["corpo texto", "x"]]) {
  check(`empresa inválida: ${name}`, !val(body).ok);
}
check("empresa com nome de 150 e descrição de 2000 vale", val({ name: "x".repeat(150), description: "y".repeat(2000) }).ok);
const base = { name: "Empresa Boa", domain: "empresa.com.br", description: "Texto" };
check("edição parcial: campos ausentes mantêm o valor atual", (r = val({ description: "Novo" }, base)).ok && r.value.name === "Empresa Boa" && r.value.domain === "empresa.com.br" && r.value.description === "Novo");
check("edição: domínio null remove o domínio", (r = val({ domain: null }, base)).ok && r.value.domain === null);
check("nomes iguais são válidos (empresas não são juntadas pelo nome)", val({ name: "Empresa Boa" }).ok && val({ name: "empresa boa" }).ok);

// ---- Condição SQL pública
const without = R.publicRecruiterCondition(false), withC = R.publicRecruiterCondition(true);
check("condição pública sem tabelas de empresa: só o status", without === "status = 'Ativa'");
check("condição pública com empresas: vaga avulsa ou empresa Ativa", /company_id IS NULL OR company_id IN \(SELECT id FROM companies WHERE status = 'Ativa'\)/.test(withC) && withC.startsWith("status = 'Ativa' AND"), withC);
check("condição pública não tem parâmetros nem ponto e vírgula", !/[?;]/.test(withC) && !/[?;]/.test(without));

console.log(`\n${ok} de ${ok + fail} passaram`);
process.exitCode = fail ? 1 : 0;
