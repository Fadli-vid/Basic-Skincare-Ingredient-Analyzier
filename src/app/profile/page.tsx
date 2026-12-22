// src/app/profile/page.tsx
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { redirect } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import ProfileForm from "@/components/profile/ProfileForm";

export default async function ProfilePage() {
  const session = await getServerSession(authOptions);
  
  if (!session || !session.user) {
    redirect("/");
  }

  const userId = (session.user as { id: string }).id;

  // 1. Ambil data User dan Profile secara bersamaan dari Database
  const userRecord = await prisma.user.findUnique({
    where: { id: userId },
    include: { profile: true } // Mengambil data profil yang terhubung
  });

  if (!userRecord) {
    redirect("/");
  }

  // 2. Siapkan data awal untuk Form
  const initialData = {
    name: userRecord.name || "",
    skinType: userRecord.profile?.skinType,
    age: userRecord.profile?.age,
    severity: userRecord.profile?.severity,
    primaryFocus: userRecord.profile?.primaryFocus,
    allergies: userRecord.profile?.allergies,
    isPregnantOrNursing: userRecord.profile?.isPregnantOrNursing ?? false,
    pregnancyStatus:
      userRecord.profile?.pregnancyStatus ||
      (userRecord.profile?.isPregnantOrNursing ? "PREGNANT" : "NONE"),
    hasBarrierCondition: userRecord.profile?.hasBarrierCondition ?? false,
    usingPrescriptionAcneMed: userRecord.profile?.usingPrescriptionAcneMed ?? false,
  };

  return (
    <main className="min-h-screen p-3 sm:p-5 lg:p-8 flex flex-col items-center font-sans py-6 sm:py-10 relative overflow-hidden">
      {/* Ambient Blobs — hidden on mobile via CSS */}
      <div className="ambient-blob ambient-blob-1" />
      <div className="ambient-blob ambient-blob-2" />
      <div className="ambient-blob ambient-blob-3" />

      <div className="max-w-5xl w-full mb-5 sm:mb-7 relative z-10 space-y-4">
        {/* Back Button Bar */}
        <div className="flex items-center justify-between">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 glass-card px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold text-teal-700 dark:text-teal-300 border border-slate-200/80 dark:border-slate-700/70 hover:border-teal-300 dark:hover:border-teal-600 transition-all shadow-sm btn-press"
            title="Kembali ke Dashboard"
          >
            <span className="text-base leading-none">←</span>
            <span>Kembali</span>
          </Link>
        </div>

        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-2 glass-card px-4 py-1.5 rounded-full text-xs font-bold text-teal-600 dark:text-teal-400">
            <span className="w-1.5 h-1.5 bg-teal-400 rounded-full animate-pulse" />
            Profil Kulit
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            <span className="gradient-text">Lengkapi Profil Kulitmu</span> ✨
          </h1>
          <p className="text-slate-500 dark:text-slate-400 font-medium text-sm hidden sm:block">
            Bantu AI memahami kondisi kulitmu secara spesifik untuk hasil analisis yang personal dan akurat.
          </p>
        </div>
      </div>
      
      {/* Sekarang data dikirim langsung dari Database! */}
      <ProfileForm initialData={initialData} />
    </main>
  );
}