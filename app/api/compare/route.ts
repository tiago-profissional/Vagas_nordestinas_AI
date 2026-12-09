import { NextResponse } from "next/server";

import { rankJobs } from "../../lib/job-match";
import { getConfirmedProfile, noStore, requireResumeUser, resumeErrorResponse, resumeLimit } from "../../lib/resumes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// O currículo vem sempre da sessão: o navegador não escolhe de quem é.
export async function GET(request: Request) {
  try {
    const user = await requireResumeUser(request);
    const limited = resumeLimit(user.id, "match", 120, 10 * 60 * 1000);
    if (limited) return limited;
    const profile = await getConfirmedProfile(user.id);
    if (!profile) return NextResponse.json({ resume: null, jobs: [], areas: [] }, { headers: noStore });
    return NextResponse.json(
      {
        resume: { skills: profile.skills, experience: profile.totalExperience, location: profile.location },
        ...(await rankJobs(profile, new URL(request.url).searchParams)),
      },
      { headers: noStore },
    );
  } catch (error) {
    return resumeErrorResponse(error);
  }
}
