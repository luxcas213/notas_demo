import type { NextAuthConfig } from "next-auth";

/**
 * The edge-safe half of the Auth.js config.
 *
 * The middleware runs on the Edge Runtime, which has no Node built-ins, so it
 * can't import anything that reaches Prisma or bcrypt. It only needs to read
 * and verify the session cookie — the providers and the database adapter live
 * in `auth.ts`, which only ever runs on the server.
 */
export const authConfig = {
  pages: { signIn: "/login" },
  session: { strategy: "jwt" },
  providers: [],
  callbacks: {
    jwt: async ({ token, user }) => {
      if (user) token.sub = user.id;
      return token;
    },
    session: async ({ session, token }) => {
      if (session.user && token.sub) session.user.id = token.sub;
      return session;
    },
  },
} satisfies NextAuthConfig;
