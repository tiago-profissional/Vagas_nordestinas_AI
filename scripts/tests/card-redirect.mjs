// A lista antiga /jobs leva à busca do portal; o detalhe /jobs/[id] não muda.
import { call, check, summary, waitServer } from "./helpers.mjs";

await waitServer();
const html = { Accept: "text/html" };
const get = (path) => fetch(`http://127.0.0.1:3155${path}`, { redirect: "manual", headers: html });
let r = await get("/jobs");
check("/jobs -> 307 para /portal/jobs", r.status === 307 && r.headers.get("location") === "/portal/jobs", `${r.status} ${r.headers.get("location")}`);
r = await get("/jobs?search=vendedor&mode=remote");
check("os filtros da URL vão junto", r.headers.get("location") === "/portal/jobs?search=vendedor&mode=remote", r.headers.get("location"));
check("o destino abre", (await get("/portal/jobs")).status === 200);
check("o detalhe /jobs/[id] não é redirecionado", ![301, 302, 307, 308].includes((await get("/jobs/1")).status));
check("a API de vagas não é redirecionada", (await call(null, "GET", "/portal/api/database-jobs")).status === 200);
summary();
