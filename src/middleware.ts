import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "@/auth.config";

// Deliberately built from the edge-safe config: importing `@/auth` would pull
// Prisma into the Edge Runtime bundle, which can't load Node built-ins.
const { auth } = NextAuth(authConfig);

/**
 * Gates the app pages. API routes guard themselves (`withUser`) so they can
 * answer 401 as JSON instead of redirecting a fetch to an HTML login page.
 */
export default auth((request) => {
  const { pathname } = request.nextUrl;
  const isPublic = pathname === "/login" || pathname === "/signup";

  if (!request.auth && !isPublic) {
    const url = new URL("/login", request.nextUrl);
    // Come back to where they were headed once they sign in.
    if (pathname !== "/") url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  if (request.auth && isPublic) {
    return NextResponse.redirect(new URL("/", request.nextUrl));
  }

  return NextResponse.next();
});

export const config = {
  // Everything except API routes, Next internals and static files.
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
