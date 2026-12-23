// app/api/auth/[...nextauth]/route.ts

import NextAuth, { NextAuthOptions } from "next-auth";
import GoogleProvider from "next-auth/providers/google";

import { PrismaAdapter } from "@next-auth/prisma-adapter";
import { prisma } from "@/lib/prisma";

const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60; // 7 hari
const SESSION_UPDATE_AGE_SECONDS = 24 * 60 * 60; // perbarui token maksimal tiap 24 jam
const DB_USER_CHECK_INTERVAL_MS = 30 * 60 * 1000; // cek keberadaan user di DB tiap 30 menit

export const authOptions: NextAuthOptions = {
  secret: process.env.NEXTAUTH_SECRET,
  adapter: PrismaAdapter(prisma),
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      allowDangerousEmailAccountLinking: true,
    }),
  ],
  session: {
    strategy: "jwt",
    maxAge: SESSION_MAX_AGE_SECONDS,
    updateAge: SESSION_UPDATE_AGE_SECONDS,
  },
  callbacks: {
    async jwt({ token, user }) {
      const now = Date.now();

      if (user) {
        token.id = user.id;
        token.invalidUser = false;
        token.dbCheckedAt = now;
        return token;
      }

      // Validasi berkala (throttle 30 menit) apakah user masih ada di database
      // Menghindari query DB berlebih di setiap request sekaligus tetap menangani user terhapus
      if (token.id && !token.invalidUser) {
        const lastChecked = typeof token.dbCheckedAt === "number" ? token.dbCheckedAt : 0;
        if (now - lastChecked >= DB_USER_CHECK_INTERVAL_MS) {
          try {
            const dbUser = await prisma.user.findUnique({
              where: { id: token.id as string },
              select: { id: true },
            });
            if (!dbUser) {
              // User sudah dihapus dari DB → tandai token tidak valid
              return { ...token, id: null, invalidUser: true, dbCheckedAt: now };
            }
            token.dbCheckedAt = now;
          } catch {
            // DB error sementara → biarkan token tetap valid agar user tidak logout prematur
          }
        }
      }

      return token;
    },
    async session({ session, token }) {
      // Jika user sudah dihapus (invalidUser), kosongkan session user
      if (token.invalidUser) {
        return { ...session, user: undefined } as typeof session;
      }
      if (session.user && token.id) {
        (session.user as { id?: string }).id = token.id as string;
      }
      return session;
    },
    async redirect({ baseUrl }) {
      // Setelah login, selalu kembali ke halaman utama (Beranda)
      // Logic pengecekan profil dilakukan di server component halaman utama
      return baseUrl;
    },
  },
  pages: {
    signIn: "/", // Halaman login = halaman utama (pop-up modal)
  },
};

const handler = NextAuth(authOptions);
export { handler as GET, handler as POST };