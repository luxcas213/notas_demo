import { NextResponse } from "next/server";
import { auth } from "@/auth";

/**
 * Wraps a route handler so it only runs for a signed-in user, and turns thrown
 * errors into JSON instead of a stack trace.
 *
 * The domain layer signals "not yours" and "doesn't exist" with the same
 * message on purpose — mapping those to 404 here keeps that from leaking which
 * ids exist.
 */
export function withUser<Context>(
  handler: (userId: string, request: Request, context: Context) => Promise<unknown>,
) {
  return async (request: Request, context: Context) => {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }

    try {
      return NextResponse.json(await handler(session.user.id, request, context));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Error inesperado";
      const status = /no encontrad[ao]/i.test(message) ? 404 : 400;
      return NextResponse.json({ error: message }, { status });
    }
  };
}

/** Route params arrive as a Promise in Next.js 16. */
export type RouteContext = { params: Promise<{ id: string }> };
