// src/app/profile/page.tsx
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import AppIcon from "@/components/ui/AppIcon";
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
    <main className="min-h-screen p-3 sm:p-4 lg:p-6 font-sans relative overflow-x-clip">
      {/* Background — konsisten dengan Dashboard & Riwayat */}
      <div className="fixed inset-0 dot-pattern pointer-events-none z-0" />
      <div className="ambient-blob ambient-blob-1" />
      <div className="ambient-blob ambient-blob-2" />
      <div className="ambient-blob ambient-blob-3" />

      <div className="max-w-5xl w-full mx-auto space-y-5 sm:space-y-6 relative z-10">
        {/* Header — glass card konsisten dengan halaman Riwayat */}
        <header className="glass-card rounded-3xl p-4 sm:p-5 relative overflow-hidden border border-slate-200/80 dark:border-slate-700/80 shadow-sm">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-teal-400 via-cyan-400 to-indigo-400" />

          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="w-10 h-10 rounded-xl flex items-center justify-center transition-all border bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 hover:border-teal-200 dark:hover:border-teal-600 text-teal-600 dark:text-teal-400 btn-press shrink-0"
              title="Kembali ke Dashboard"
              aria-label="Kembali ke Dashboard"
            >
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <div className="flex-1 min-w-0">
              <h1 className="text-lg sm:text-xl font-bold text-gray-900 dark:text-slate-100 flex items-center gap-1.5">
                <span className="truncate">
                  Profil <span className="gradient-text">Kulit</span>
                </span>
                <AppIcon name="sparkles" size={18} />
              </h1>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-medium mt-0.5 truncate">
                Bantu AI memahami kondisi kulitmu untuk hasil analisis yang akurat.
              </p>
            </div>
          </div>
        </header>

        {/* Sekarang data dikirim langsung dari Database! */}
        <ProfileForm initialData={initialData} />
      </div>
    </main>
  );
}