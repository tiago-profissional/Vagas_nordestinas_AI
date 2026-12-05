// Validações de upload de currículo: limite de corpo em stream, magic bytes
// e inspeção de ZIP (DOCX) contra descompressão excessiva.

export const MAX_CV_FILE_SIZE = 5 * 1024 * 1024;
// Margem para os cabeçalhos multipart além do arquivo.
export const MAX_CV_BODY_SIZE = MAX_CV_FILE_SIZE + 64 * 1024;

export const MAX_DOCX_ENTRIES = 1000;
export const MAX_DOCX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024;
export const MAX_DOCX_RATIO = 200;

export class UploadRejectedError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "UploadRejectedError";
    this.status = status;
  }
}

/**
 * Lê o corpo da requisição aplicando o limite ANTES de acumular tudo na
 * memória: confere o Content-Length e conta os bytes durante a leitura (o
 * Content-Length pode faltar ou ser falso com transferência chunked).
 */
export async function readBodyWithLimit(request: Request, maxBytes: number) {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new UploadRejectedError("O arquivo deve ter no máximo 5 MB.", 413);
  }
  if (!request.body) {
    throw new UploadRejectedError("Nenhum arquivo enviado.", 400);
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new UploadRejectedError("O arquivo deve ter no máximo 5 MB.", 413);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks, received);
}

export function hasPdfMagic(bytes: Uint8Array) {
  return (
    bytes.length >= 5 &&
    bytes[0] === 0x25 && // %
    bytes[1] === 0x50 && // P
    bytes[2] === 0x44 && // D
    bytes[3] === 0x46 && // F
    bytes[4] === 0x2d // -
  );
}

export function hasZipMagic(bytes: Uint8Array) {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  );
}

/**
 * Lê o diretório central do ZIP (sem descompactar nada) e recusa arquivos com
 * entradas demais, tamanho descompactado total grande ou razão de compressão
 * suspeita. Os tamanhos declarados podem ser forjados, por isso o chamador
 * também aplica um timeout na extração.
 */
export function assertSafeZip(buffer: Buffer) {
  const reject = () =>
    new UploadRejectedError("O arquivo DOCX é inválido ou muito grande.", 400);

  const EOCD_SIGNATURE = 0x06054b50;
  const CENTRAL_SIGNATURE = 0x02014b50;
  const minOffset = Math.max(0, buffer.length - (22 + 0xffff));
  let eocd = -1;
  for (let i = buffer.length - 22; i >= minOffset; i -= 1) {
    if (buffer.readUInt32LE(i) === EOCD_SIGNATURE) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw reject();

  const entries = buffer.readUInt16LE(eocd + 10);
  const centralSize = buffer.readUInt32LE(eocd + 12);
  const centralOffset = buffer.readUInt32LE(eocd + 16);
  if (
    entries === 0 ||
    entries > MAX_DOCX_ENTRIES ||
    centralOffset + centralSize > buffer.length
  ) {
    throw reject();
  }

  let cursor = centralOffset;
  let totalUncompressed = 0;
  for (let index = 0; index < entries; index += 1) {
    if (
      cursor + 46 > buffer.length ||
      buffer.readUInt32LE(cursor) !== CENTRAL_SIGNATURE
    ) {
      throw reject();
    }
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);

    totalUncompressed += uncompressedSize;
    if (
      totalUncompressed > MAX_DOCX_UNCOMPRESSED_BYTES ||
      (uncompressedSize > 1024 * 1024 &&
        uncompressedSize / Math.max(compressedSize, 1) > MAX_DOCX_RATIO)
    ) {
      throw reject();
    }
    cursor += 46 + nameLength + extraLength + commentLength;
  }
}

export function withTimeout<T>(promise: Promise<T>, ms: number, message: string) {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, rejectTimeout) => {
    timer = setTimeout(
      () => rejectTimeout(new UploadRejectedError(message, 422)),
      ms,
    );
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
