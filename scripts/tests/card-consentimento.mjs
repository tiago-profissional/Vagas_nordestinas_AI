// Consentimento antes de enviar o currículo à IA. Ambiente isolado.
// Rode sem e com FAKE_AI=1 (com FAKE_AI, conta o que chega à IA falsa).
import { call, check, signup, summary, waitServer } from "./helpers.mjs";
import { formWith, makeDocx, SAMPLE_CV, waitResume } from "./docx.mjs";
import { FAKE, fakeGemini, PROFILE, seedJob, userWithResume } from "./fase31.mjs";

await waitServer();
const fake = FAKE ? await fakeGemini() : null;
fake?.set(() => ({ ...PROFILE, aiAnalysis: [{ text: "Dica da IA falsa", status: "success" }], score: 80 }));

const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
const set = (user, granted, type = "resume_ai") => call(user.cookie, "PUT", "/api/consents", { type, granted });
async function upload(user, bytes, name) {
  const r = await call(user.cookie, "POST", "/api/resumes", formWith(bytes, name));
  return waitResume(call, user.cookie, r.data.resume.id);
}
const docx = await makeDocx(SAMPLE_CV);

const A = await signup("consent-a");
let r = await call(A.cookie, "GET", "/api/consents");
check("a autorização da IA começa desligada", r.data.consents.resume_ai?.granted === false);
check("sem login não autoriza", (await call(null, "PUT", "/api/consents", { type: "resume_ai", granted: true })).status === 401);
r = await call(A.cookie, "POST", "/api/upload-cv", formWith(docx, "cv.docx"));
check("rota antiga /api/upload-cv sem autorização -> 403", r.status === 403, r.status);

if (!FAKE) {
  let resume = await upload(A, docx, "cv.docx");
  check("DOCX sem autorização é lido por regras", resume?.status === "completed", resume?.status);
  resume = await upload(A, PDF, "cv.pdf");
  check("sem chave, PDF continua avisando que a leitura está indisponível", resume?.errorCode === "pdf_needs_ai", resume?.errorCode);
  await set(A, true);
  r = await call(A.cookie, "GET", "/api/consents");
  check("autorizar fica gravado", r.data.consents.resume_ai.granted === true);
  check("autorizar a IA não autoriza alertas nem recomendações", !r.data.consents.alerts.granted && !r.data.consents.recommendations.granted);
  await set(A, false);
  r = await call(A.cookie, "GET", "/api/consents");
  check("retirar fica gravado", r.data.consents.resume_ai.granted === false);
} else {
  const sent = () => fake.calls.length;
  let before = sent();
  let resume = await upload(A, docx, "cv.docx");
  check("DOCX sem autorização: lido por regras, nada enviado", resume?.status === "completed" && sent() === before, sent() - before);

  const pdf = await upload(A, PDF, "cv.pdf");
  check("PDF sem autorização: não é lido e nada é enviado", pdf?.errorCode === "needs_consent" && sent() === before, pdf?.errorCode);
  let last = pdf;
  for (let i = 0; i < 4; i++) {
    await call(A.cookie, "POST", `/api/resumes/${pdf.id}/retry`);
    last = await waitResume(call, A.cookie, pdf.id);
  }
  check("tentar sem autorizar não envia nada nem gasta as tentativas", last?.canRetry === true && sent() === before, `${last?.canRetry} ${sent() - before}`);

  await set(A, true, "recommendations");
  await upload(A, docx, "cv.docx");
  check("o consentimento de recomendações não libera o envio", sent() === before, sent() - before);

  await set(A, true);
  await call(A.cookie, "POST", `/api/resumes/${pdf.id}/retry`);
  resume = await waitResume(call, A.cookie, pdf.id);
  check("depois do sim, o mesmo PDF é enviado e lido", resume?.status === "completed" && sent() === before + 1, `${resume?.status} ${sent() - before}`);
  check("o que foi enviado é o PDF", (fake.calls.at(-1) || "").includes("application/pdf"));
  before = sent();
  await upload(A, docx, "cv.docx");
  check("com autorização, o DOCX também vai para a IA", sent() === before + 1, sent() - before);

  await set(A, false);
  before = sent();
  resume = await upload(A, docx, "cv.docx");
  check("depois de retirar, nada mais é enviado na análise", resume?.status === "completed" && sent() === before, sent() - before);

  const B = await userWithResume("consent-b");
  const jobId = seedJob();
  await set(B, true);
  await set(B, false);
  before = sent();
  const letter = await call(B.cookie, "POST", `/api/resumes/${B.resumeId}/cover-letter/${jobId}`, { language: "pt" });
  const optimize = await call(B.cookie, "POST", `/api/resumes/${B.resumeId}/optimize`, { jobId });
  check("depois de retirar, carta e otimização usam o modo sem IA",
    letter.data.mode === "template" && optimize.data.mode === "rules" && sent() === before, sent() - before);
  fake.close();
}
summary();
