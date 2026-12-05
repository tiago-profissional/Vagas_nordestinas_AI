// Gera um DOCX mínimo em memória (jszip já vem com o mammoth).
import JSZip from "jszip";

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function makeDocx(text) {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file("_rels/.rels", '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  const body = text.split("\n").map((l) => `<w:p><w:r><w:t xml:space="preserve">${esc(l)}</w:t></w:r></w:p>`).join("");
  zip.file("word/document.xml", `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`);
  return zip.generateAsync({ type: "nodebuffer" });
}

export const SAMPLE_CV = `Maria da Silva
Recife - PE
maria@example.com
Experiência
Desenvolvedora - Empresa Alfa - 2022 - atual
• Criei telas em React usado por 200 pessoas
Formação
Sistemas de Informação - UFPE - 2018 - 2022
Habilidades
React, SQL, Git
Idiomas
Português`;

export function formWith(bytes, name) {
  const form = new FormData();
  form.append("file", new Blob([bytes]), name);
  return form;
}

/** Espera o processamento terminar (completed ou failed). */
export async function waitResume(call, cookie, id) {
  for (let i = 0; i < 40; i++) {
    const r = await call(cookie, "GET", `/api/resumes/${id}/status`);
    if (!["queued", "processing"].includes(r.data?.resume?.status)) return r.data?.resume;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  return null;
}
