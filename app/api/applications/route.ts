import { NextResponse } from "next/server";

import { getAuthPool } from "../../lib/auth";
import {
  ApplicationRow,
  applicationsErrorResponse,
  readApplicationInput,
  requireApplicationUser,
  saveApplication,
  toPublicApplication,
} from "../../lib/applications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await requireApplicationUser(request);
    const [rows] = await getAuthPool().execute<ApplicationRow[]>(
      `SELECT id, user_id, job_id, job_source, job_title, company, location,
              apply_url, status, created_at, updated_at
       FROM portal_job_applications
       WHERE user_id = ?
       ORDER BY updated_at DESC, id DESC`,
      [user.id],
    );
    return NextResponse.json(
      {
        success: true,
        applications: rows.map(toPublicApplication),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return applicationsErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireApplicationUser(request);
    const input = await readApplicationInput(request);
    const application = await saveApplication(user.id, input);
    return NextResponse.json(
      { success: true, application: toPublicApplication(application) },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return applicationsErrorResponse(error);
  }
}
