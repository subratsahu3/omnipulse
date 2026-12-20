import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_SESSION_COOKIE_NAME,
  authenticateAdmin,
  changeAdminPassword,
  getAdminSessionFromRequest,
  revokeAdminSession,
} from "@/lib/services/admin-auth-service";

function isSecureCookie(req: NextRequest): boolean {
  const proto = req.headers.get("x-forwarded-proto");
  return req.nextUrl.protocol === "https:" || proto === "https";
}

export async function GET(req: NextRequest) {
  const session = getAdminSessionFromRequest(req);
  return NextResponse.json(
    {
      authenticated: session.authenticated,
      username: session.username,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      username?: string;
      password?: string;
    };

    if (
      typeof body.username !== "string" ||
      typeof body.password !== "string" ||
      !body.username.trim() ||
      !body.password
    ) {
      return NextResponse.json(
        { error: "Username and password are required" },
        { status: 400 },
      );
    }

    const rateKey =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      "local";

    const auth = authenticateAdmin({
      username: body.username,
      password: body.password,
      rateKey,
    });

    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const res = NextResponse.json(
      { ok: true, authenticated: true, username: auth.username },
      { headers: { "Cache-Control": "no-store" } },
    );
    res.cookies.set(ADMIN_SESSION_COOKIE_NAME, auth.token, {
      httpOnly: true,
      sameSite: "lax",
      secure: isSecureCookie(req),
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload" },
      { status: 400 },
    );
  }
}

export async function DELETE(req: NextRequest) {
  const session = getAdminSessionFromRequest(req);
  if (session.authenticated) {
    revokeAdminSession(session.userId);
  }
  const res = NextResponse.json(
    { ok: true, authenticated: false, username: null },
    { headers: { "Cache-Control": "no-store" } },
  );
  res.cookies.set(ADMIN_SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: isSecureCookie(req),
    path: "/",
    maxAge: 0,
  });
  return res;
}

export async function PATCH(req: NextRequest) {
  const session = getAdminSessionFromRequest(req);
  if (!session.authenticated) {
    return NextResponse.json(
      { error: "Administrator sign-in required" },
      { status: 401 },
    );
  }
  try {
    const body = (await req.json()) as {
      currentPassword?: string;
      newPassword?: string;
    };
    const updated = changeAdminPassword({
      userId: session.userId,
      currentPassword: body.currentPassword || "",
      newPassword: body.newPassword || "",
    });
    if (!updated.ok) {
      return NextResponse.json(
        { error: updated.error },
        { status: updated.status },
      );
    }
    const res = NextResponse.json(
      { ok: true, username: updated.username },
      { headers: { "Cache-Control": "no-store" } },
    );
    res.cookies.set(ADMIN_SESSION_COOKIE_NAME, updated.token, {
      httpOnly: true,
      sameSite: "lax",
      secure: isSecureCookie(req),
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload" },
      { status: 400 },
    );
  }
}
