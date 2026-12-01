import type { CreateTicketPayload } from "../../support/types/Ticket";

async function requestTickets(
  method: "GET" | "POST",
  options: { body?: CreateTicketPayload; signal?: AbortSignal } = {},
) {
  const { body, signal } = options;
  const response = await fetch("/api/tickets", {
    method,
    headers: {
      Accept: "application/json",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal,
    credentials: "same-origin",
    cache: "no-store",
  });
  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw Object.assign(
      new Error(
        data?.message || "Não foi possível concluir a operação de suporte.",
      ),
      { status: response.status },
    );
  }
  return data;
}

export async function fetchTickets({
  signal,
}: {
  signal?: AbortSignal;
} = {}): Promise<unknown> {
  return requestTickets("GET", { signal });
}

export async function createTicket(
  payload: CreateTicketPayload,
): Promise<unknown> {
  return requestTickets("POST", { body: payload });
}
