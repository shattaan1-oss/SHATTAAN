import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { compare, hash } from "bcryptjs";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import {
  clearLoginFailureCount,
  isLoginRateLimited,
  recordLoginFailure,
} from "@/lib/auth/loginRateLimit";

let dummyPasswordHash: Promise<string> | undefined;

function getDummyPasswordHash() {
  dummyPasswordHash ??= hash(randomBytes(32).toString("hex"), 12);
  return dummyPasswordHash;
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: {
    strategy: "jwt",
  },

  providers: [
    Credentials({
      name: "Email and Password",

      credentials: {
        email: {
          label: "Email",
          type: "email",
        },
        password: {
          label: "Password",
          type: "password",
        },
      },

      async authorize(credentials, request) {
        if (
          typeof credentials?.email !== "string" ||
          typeof credentials?.password !== "string"
        ) {
          return null;
        }

        const email = credentials.email.trim().toLowerCase();
        const password = credentials.password;

        const rateLimit = await isLoginRateLimited(email, request.headers);
        if (rateLimit.blocked) {
          // Keep the failed-login work similar for known and unknown accounts.
          await compare(password, await getDummyPasswordHash());
          return null;
        }

        const user = await prisma.user.findUnique({
          where: { email },
        });

        if (!user) {
          await compare(password, await getDummyPasswordHash());
          await recordLoginFailure(email, request.headers).catch(() => undefined);
          return null;
        }

        const passwordMatches = await compare(password, user.passwordHash);

        if (!passwordMatches) {
          await recordLoginFailure(email, request.headers).catch(() => undefined);
          return null;
        }

        await clearLoginFailureCount(email).catch(() => undefined);

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          customerId: user.customerId,
        };
      },
    }),
  ],

  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.userId = user.id;
        token.role = user.role;
        token.customerId = user.customerId;
      } else if (typeof token.userId === "string" && token.userId.length > 0) {
        const currentUser = await prisma.user.findUnique({
          where: { id: token.userId },
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            customerId: true,
          },
        });

        if (currentUser) {
          token.userId = currentUser.id;
          token.name = currentUser.name;
          token.email = currentUser.email;
          token.role = currentUser.role;
          token.customerId = currentUser.customerId;
        } else {
          // A deleted or revoked account must not keep stale session claims.
          token.userId = "";
          token.name = undefined;
          token.email = undefined;
          token.role = "CUSTOMER";
          token.customerId = null;
        }
      }

      return token;
    },

    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.userId as string;
        session.user.role = token.role as "CUSTOMER" | "ADMIN";
        session.user.customerId = token.customerId as string | null;
      }

      return session;
    },
  },

  pages: {
    signIn: "/account/login",
  },
});
