// Card #78: arquivos de currículo. Ficam FORA de public/, com nome gerado no
// servidor. Só saem do disco por uma rota que confere o dono.
import { randomBytes } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

import { assertSafeZip, hasPdfMagic, hasZipMagic, MAX_CV_FILE_SIZE, UploadRejectedError } from "./cv-upload-guards";

export type ResumeKind = "pdf" | "docx";

export function resumeStorageDir() {
  return resolve(process.env.RESUME_STORAGE_DIR?.trim() || join(process.cwd(), "storage", "resumes"));
}

const STORED_NAME = /^[a-f0-9]{48}\.(pdf|docx)$/;

/** Confere extensão, tamanho e conteúdo real do arquivo. */
export function checkResumeFile(originalName: string, bytes: Buffer): ResumeKind {
  const extension = originalName.split(".").pop()?.toLowerCase();
  if (extension !== "pdf" && extension !== "docx") throw new UploadRejectedError("Formato inválido. Envie um arquivo PDF ou DOCX.", 400);
  if (!bytes.length) throw new UploadRejectedError("O arquivo enviado está vazio.", 400);
  if (bytes.length > MAX_CV_FILE_SIZE) throw new UploadRejectedError("O arquivo deve ter no máximo 5 MB.", 413);
  if (extension === "pdf") {
    if (!hasPdfMagic(bytes)) throw new UploadRejectedError("O arquivo não é um PDF válido.", 400);
  } else {
    if (!hasZipMagic(bytes)) throw new UploadRejectedError("O arquivo não é um DOCX válido.", 400);
    assertSafeZip(bytes);
    // Um ZIP qualquer renomeado não tem o documento principal do Word.
    if (!bytes.includes("word/document.xml")) throw new UploadRejectedError("O arquivo não é um DOCX válido.", 400);
  }
  return extension;
}

/** Nome exibido: sem caminho, sem caracteres de controle. */
export function cleanOriginalName(name: string) {
  return name.split("/").pop()!.replace(/[\u0000-\u001f\u007f<>:"|?*\x5c]/g, "_").slice(-120) || "curriculo";
}

export async function storeResumeFile(bytes: Buffer, kind: ResumeKind) {
  const name = `${randomBytes(24).toString("hex")}.${kind}`;
  await mkdir(resumeStorageDir(), { recursive: true });
  await writeFile(join(resumeStorageDir(), name), bytes, { flag: "wx", mode: 0o600 });
  return name;
}

export async function readResumeFile(name: string) {
  if (!STORED_NAME.test(name)) return null;
  try {
    return await readFile(join(resumeStorageDir(), name));
  } catch {
    return null;
  }
}

export async function removeResumeFile(name: string) {
  if (STORED_NAME.test(name)) await rm(join(resumeStorageDir(), name), { force: true });
}
