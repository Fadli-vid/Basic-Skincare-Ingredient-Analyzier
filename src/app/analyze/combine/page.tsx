// src/app/analyze/combine/page.tsx
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import DashboardClient from "@/app/dashboard/DashboardClient";

export default async function CombineAnalyzerPage() {
  const session = await getServerSession(authOptions);

  if (!session || !session.user) {
    redirect("/");
  }

  const userId = (session.user as { id?: string }).id;
  if (!userId) {
    redirect("/");
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: userId },
    include: { profile: true },
  });

  if (!dbUser) {
    redirect("/");
  }

  if (!dbUser.profile) {
    redirect("/profile/firstprofile");
  }

  const displayName = dbUser.name || session.user.name || "User";
  return (
    <DashboardClient
      displayName={displayName}
      isGuest={false}
      initialView="combine"
    />
  );
}
