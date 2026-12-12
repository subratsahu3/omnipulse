import { NextRequest, NextResponse } from "next/server";
import {
  getConfigStatus,
  isAllowedSecretKey,
  setRuntimeSecrets,
  type SecretKeyName,
} from "@/lib/services/config-service";

export async function GET() {
  return NextResponse.json({ status: getConfigStatus() });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const updates: Partial<Record<SecretKeyName, string>> = {};
    for (const [k, v] of Object.entries(body)) {
      if (isAllowedSecretKey(k) && typeof v === "string") {
        updates[k] = v;
      }
    }
    setRuntimeSecrets(updates);
    return NextResponse.json({ status: getConfigStatus() });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save keys" },
      { status: 400 },
    );
  }
}
