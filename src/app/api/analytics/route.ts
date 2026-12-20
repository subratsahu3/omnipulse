import { NextRequest, NextResponse } from "next/server";
import { getAdminSessionFromRequest } from "@/lib/services/admin-auth-service";
import {
  clearAnalyticsEvents,
  getAnalyticsSummary,
  recordVisitorEvent,
  sendTestWebhookAlert,
} from "@/lib/services/analytics-service";

function corsHeaders(req: NextRequest): Record<string, string> {
  const origin = req.headers.get("origin") || "";
  const allowedOrigin =
    origin === "https://subratsahu3.github.io" ||
    /^http:\/\/localhost:\d+$/.test(origin) ||
    /^http:\/\/127\.0\.0\.1:\d+$/.test(origin)
      ? origin
      : "https://subratsahu3.github.io";
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  };
}

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, { status: 204, headers: corsHeaders(req) });
}

export async function GET(req: NextRequest) {
  const headers = { ...corsHeaders(req), "Cache-Control": "no-store" };
  const admin = getAdminSessionFromRequest(req);
  if (!admin.authenticated) {
    return NextResponse.json(
      { error: "Administrator sign-in required" },
      { status: 401, headers },
    );
  }
  const summary = getAnalyticsSummary();
  return NextResponse.json(summary, { headers });
}

export async function POST(req: NextRequest) {
  const headers = corsHeaders(req);
  if (req.nextUrl.searchParams.get("test") === "1") {
    const admin = getAdminSessionFromRequest(req);
    if (!admin.authenticated) {
      return NextResponse.json(
        { ok: false, message: "Administrator sign-in required" },
        { status: 401, headers },
      );
    }
    const res = await sendTestWebhookAlert();
    return NextResponse.json(res, {
      status: res.ok ? 200 : 400,
      headers,
    });
  }

  try {
    const body = (await req.json()) as {
      visitorId?: string;
      eventType?: string;
      pagePath?: string;
      mediaTitle?: string;
      mediaId?: string;
      platform?: string;
      screenSize?: string;
      timezone?: string;
      language?: string;
      referrer?: string;
      sourceHost?: string;
    };

    if (!body.visitorId || typeof body.visitorId !== "string") {
      return NextResponse.json(
        { error: "visitorId is required" },
        { status: 400, headers },
      );
    }

    const forwarded =
      req.headers.get("x-forwarded-for") ||
      req.headers.get("x-real-ip") ||
      "";
    const event = recordVisitorEvent({
      visitorId: body.visitorId,
      eventType: body.eventType,
      pagePath: body.pagePath,
      mediaTitle: body.mediaTitle,
      mediaId: body.mediaId,
      platform: body.platform,
      userAgent: req.headers.get("user-agent") || "",
      screenSize: body.screenSize,
      timezone: body.timezone,
      language: body.language,
      referrer: body.referrer || req.headers.get("referer") || "",
      ip: forwarded,
      countryHeader:
        req.headers.get("x-vercel-ip-country") ||
        req.headers.get("cf-ipcountry") ||
        "",
      cityHeader: req.headers.get("x-vercel-ip-city") || "",
      sourceHost:
        body.sourceHost || req.headers.get("origin") || req.nextUrl.hostname,
    });

    return NextResponse.json({ ok: true, event }, { status: 201, headers });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to record analytics event",
      },
      { status: 400, headers },
    );
  }
}

export async function DELETE(req: NextRequest) {
  const admin = getAdminSessionFromRequest(req);
  if (!admin.authenticated) {
    return NextResponse.json(
      { error: "Administrator sign-in required" },
      { status: 401 },
    );
  }
  clearAnalyticsEvents();
  return NextResponse.json({ ok: true });
}
