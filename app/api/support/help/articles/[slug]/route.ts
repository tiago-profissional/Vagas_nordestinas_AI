import { NextResponse } from "next/server";

import { HELP_ARTICLES } from "../../../../../lib/help-articles";
import { isUsable } from "../../../../../lib/help-search";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const article = HELP_ARTICLES.find((a) => a.slug === slug);
  if (!article) return NextResponse.json({ message: "Artigo não encontrado." }, { status: 404 });
  return NextResponse.json({ article, current: isUsable(article) }, { headers: { "Cache-Control": "no-store" } });
}
