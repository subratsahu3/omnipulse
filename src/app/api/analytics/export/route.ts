import { NextRequest, NextResponse } from "next/server";
import { getAdminSessionFromRequest } from "@/lib/services/admin-auth-service";
import { exportVisitorCsv } from "@/lib/services/analytics-service";

export async function GET(req: NextRequest) {
  const admin = getAdminSessionFromRequest(req);
  if (!admin.authenticated) {
    return NextResponse.json(
      { error: "Administrator sign-in required" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const csv = exportVisitorCsv();
  const dateTag = new Date().toISOString().slice(0, 10);
  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="omnipulse-visitors-${dateTag}.csv"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
