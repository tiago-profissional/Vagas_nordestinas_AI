import { NextResponse } from "next/server";
import { fetchJob } from "../../../../lib/githubJobs";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(_request: Request, context: RouteContext) {
  const { id: rawId } = await context.params;
  const id = Number(rawId);
  if (!Number.isSafeInteger(id) || id < 1) {
    return NextResponse.json({ error: "ID de vaga inválido." }, { status: 400 });
  }

  try {
    const job = await fetchJob(id);
    if (!job) {
      return NextResponse.json({ error: "Vaga do GitHub não encontrada." }, { status: 404 });
    }

    return NextResponse.json({ job });
  } catch (error) {
    console.error("Portal GitHub job lookup failed:", error);
    return NextResponse.json(
      { error: "Não foi possível consultar a vaga no GitHub." },
      { status: 502 },
    );
  }
}
