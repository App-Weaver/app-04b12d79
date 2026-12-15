import { NextResponse, type NextRequest } from "next/server";
import { getNeonAuth } from "@/lib/auth/server";

const protectedPrefixes: string[] = [];

function isProtectedPath(pathname: string) {
  return protectedPrefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export async function proxy(request: NextRequest) {
  const hasSessionVerifier = request.nextUrl.searchParams.has("neon_auth_session_verifier");
  if (!hasSessionVerifier && !isProtectedPath(request.nextUrl.pathname)) {
    return NextResponse.next();
  }

  const auth = getNeonAuth();
  if (!auth) return NextResponse.next();

  return auth.middleware({ loginUrl: "/auth" })(request);
}

export const config = {
  matcher: [
    "/((?!api/auth|_next/static|_next/image|favicon.ico|icon.svg|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
