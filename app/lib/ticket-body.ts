import { TicketsApiError } from "./tickets";

/** Corpo JSON pequeno de uma rota de chamado. */
export async function readTicketBody(request: Request): Promise<unknown> {
  const tooBig = () => new TicketsApiError("Mensagem grande demais.", 413);
  if (Number(request.headers.get("content-length")) > 32 * 1024) throw tooBig();
  const text = await request.text();
  if (text.length > 32 * 1024) throw tooBig();
  try {
    return JSON.parse(text);
  } catch {
    throw new TicketsApiError("Corpo JSON inválido.", 400);
  }
}
