import { NextResponse, type NextRequest } from "next/server";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Defense-in-depth CSRF & Fetch-Metadata origin verification middleware for mutating API routes.
 */
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (!pathname.startsWith("/api/v1/") || !MUTATING_METHODS.has(req.method)) {
    return NextResponse.next();
  }

  // Signed HMAC provider webhooks authenticate via signature header rather than browser cookies.
  if (pathname.startsWith("/api/v1/video/webhooks/")) {
    return NextResponse.next();
  }

  const fetchSite = req.headers.get("sec-fetch-site");
  if (fetchSite === "cross-site") {
    return NextResponse.json(
      { error: "Cross-site state-changing requests are forbidden" },
      { status: 403 },
    );
  }

  const origin = req.headers.get("origin");
  if (origin) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      const requestHost = (
        req.headers.get("x-forwarded-host") ||
        req.headers.get("host") ||
        req.nextUrl.host
      ).toLowerCase();

      if (originHost !== requestHost) {
        return NextResponse.json(
          { error: "Origin mismatch on state-changing API request" },
          { status: 403 },
        );
      }
    } catch {
      return NextResponse.json({ error: "Invalid Origin header" }, { status: 400 });
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/api/v1/:path*"],
};
