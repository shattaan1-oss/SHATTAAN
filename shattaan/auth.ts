import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { compare } from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { enforceAuthRateLimit } from "@/lib/auth/rateLimit";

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
        const email = typeof credentials?.email === "string"
          ? credentials.email.trim().toLowerCase()
          : "";

        try {
          if (!await enforceAuthRateLimit(request, "login", email, {
            max: 10,
            windowMs: 15 * 60 * 1000,
            blockMs: 10 * 60 * 1000,
          })) return null;
        } catch {
          return null;
        }

        if (
          typeof credentials?.email !== "string" ||
          typeof credentials?.password !== "string"
        ) {
          return null;
        }

        const password = credentials.password;

        const user = await prisma.user.findUnique({
          where: { email },
        });

        if (!user) {
          return null;
        }

        const passwordMatches = await compare(password, user.passwordHash);

        if (!passwordMatches) {
          return null;
        }

        if (user.role === "CUSTOMER" && !user.emailVerifiedAt) {
          return null;
        }

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          customerId: user.customerId,
          emailVerifiedAt: user.emailVerifiedAt?.toISOString() ?? null,
          sessionVersion: user.sessionVersion,
        };
      },
    }),
  ],

  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.userId = user.id;
        token.email = user.email;
        token.role = user.role;
        token.customerId = user.customerId;
        token.emailVerifiedAt = user.emailVerifiedAt ?? null;
        token.sessionVersion = user.sessionVersion;
      } else if (typeof token.userId === "string") {
        try {
          const currentUser = await prisma.user.findUnique({
            where: { id: token.userId },
            select: { sessionVersion: true },
          });
          if (!currentUser || (token.sessionVersion ?? 0) !== currentUser.sessionVersion) return null;
        } catch {
          return null;
        }
      }

      return token;
    },

    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.userId as string;
        session.user.email = typeof token.email === "string" ? token.email : null;
        session.user.role = token.role as "CUSTOMER" | "ADMIN";
        session.user.customerId = token.customerId as string | null;
        session.user.emailVerifiedAt = token.emailVerifiedAt as string | null;
        session.user.sessionVersion = (token.sessionVersion as number | undefined) ?? 0;
      }

      return session;
    },
  },

  pages: {
    signIn: "/account/login",
  },
});
