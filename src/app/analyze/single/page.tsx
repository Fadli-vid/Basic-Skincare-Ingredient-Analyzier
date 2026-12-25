// src/app/analyze/single/page.tsx
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import AppIcon from "@/components/ui/AppIcon";
import SingleAnalyzer from "@/components/analyze/SingleAnalyzer";

export default async function SingleAnalyzerPage() {
  const session = await getServerSession(authOptions);
  
  if (!session) {
    redirect("/");
  }

  return (
    <main className="min-h-screen w-full overflow-x-clip bg-[#F4F4F5] dark:bg-slate-950 p-2 sm:p-4 lg:p-6 font-sans">
      <div className="max-w-7xl mx-auto space-y-3 sm:space-y-6">
        
        {/* Tombol Kembali & Header (Kompak 1-Baris di Mobile) */}
        <div className="flex items-center sm:items-start sm:flex-col gap-2.5 sm:gap-3 mb-2 sm:mb-6">
          <Link
            href="/"
            className="w-9 h-9 sm:w-auto sm:h-auto rounded-xl sm:rounded-none bg-white dark:bg-slate-900 sm:bg-transparent dark:sm:bg-transparent border border-slate-200 dark:border-slate-700 sm:border-0 flex items-center justify-center gap-2 text-sm font-bold text-teal-700 dark:text-teal-300 sm:text-gray-500 sm:hover:text-black dark:sm:hover:text-white transition-colors shrink-0 shadow-xs sm:shadow-none"
            title="Kembali ke Dashboard"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Kembali ke Dashboard</span>
          </Link>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-3xl font-extrabold text-gray-900 dark:text-slate-100 tracking-tight truncate flex items-center gap-2">
              <span>Single Ingredient</span>
              <AppIcon name="microscope" size={26} />
            </h1>
            <p className="text-gray-500 dark:text-slate-400 mt-1 text-sm hidden sm:block">
              Tempelkan komposisi produkmu di bawah ini. AI akan menganalisis kecocokan secara spesifik berdasarkan profil kulitmu.
            </p>
          </div>
        </div>

        {/* Memanggil Komponen UI Analisis */}
        <SingleAnalyzer />
        
        {/* Opsional: Widget Edukasi di Bawah (agar tampilan grid konsisten) */}
        
      </div>
    </main>
  );
}