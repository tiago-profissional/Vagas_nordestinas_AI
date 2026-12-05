// Card #79: a nota vem junto do perfil do dono.
import { call, check, summary, signup, waitServer } from "./helpers.mjs";
import { makeDocx, SAMPLE_CV, formWith, waitResume } from "./docx.mjs";

await waitServer();
const a = await signup("nota-a");
const b = await signup("nota-b");
const up = await call(a.cookie, "POST", "/api/resumes", formWith(await makeDocx(SAMPLE_CV), "cv.docx"));
const id = up.data.resume.id;
await waitResume(call, a.cookie, id);
const path = `/api/resumes/${id}/profile`;
let r = await call(a.cookie, "GET", path);
const first = r.data.analysis;
check("nota e grupos", r.status === 200 && first.total > 0 && first.groups.length === 3 && first.disclaimer.includes("não indica"));
check("gaps com campo e sugestão", first.gaps.every((g) => g.field && g.suggestion));
check("sem login: 401", (await call(null, "GET", path)).status === 401);
check("outra conta: 404", (await call(b.cookie, "GET", path)).status === 404);
const profile = { ...r.data.profile, phone: "(81) 98888-7777", summary: "Desenvolvedora com experiência em React e SQL, com foco em produtos web usados por muitas pessoas todo dia." };
r = await call(a.cookie, "PATCH", path, { profile, confirm: true, revision: 0 });
check("nota é recalculada sobre o confirmado", r.status === 200 && r.data.analysis.total > first.total);
check("painel abre", (await call(null, "GET", "/dashboard", undefined, { Accept: "text/html" })).status === 200);
summary();
