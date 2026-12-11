import { NextResponse } from "next/server";

import { getAuthPool } from "../../lib/auth";
import {
  APPLICATION_COLUMNS,
  ApplicationRow,
  applicationsErrorResponse,
  readApplicationInput,
  requireApplicationUser,
  saveApplication,
  toPublicApplication,
} from "../../lib/applications";
import { findClosedJobKeys, jobRefKey } from "../../lib/closed-jobs";
import { loadSharedInfo, withShared } from "../../lib/portal-apply";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await requireApplicationUser(request);
    const [rows] = await getAuthPool().execute<ApplicationRow[]>(
      `SELECT ${APPLICATION_COLUMNS}
       FROM portal_job_applications
       WHERE user_id = ?
       ORDER BY updated_at DESC, id DESC`,
      [user.id],
    );
    const closed = await findClosedJobKeys(rows);
    const shared = await loadSharedInfo(rows.map((row) => Number(row.id)));
    return NextResponse.json(
      {
        success: true,
        applications: rows.map((row) => withShared(toPublicApplication(row, closed.has(jobRefKey(row))), shared)),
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
