import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function GET() {
  const db = getDb();
  const row = db.prepare("SELECT COUNT(*) as accounts FROM accounts").get() as {
    accounts: number;
  };
  return NextResponse.json({
    ok: true,
    service: "omnipulse",
    accountsCount: row.accounts,
    timestamp: new Date().toISOString(),
  });
}
