// src/app/analyze/single/page.tsx
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { redirect } from "next/navigation";
import Link from "next/link";
import SingleAnalyzer from "@/components/analyze/SingleAnalyzer";

export default async function SingleAnalyzerPage() {
  const session = await getServerSession(authOptions);
  
  if (!session) {
    redirect("/");
  }

  return (
    <main className="min-h-screen w-full overflow-x-clip bg-[#F4F4F5] dark:bg-slate-950 p-3 sm:p-4 lg:p-6 font-sans">
      <div className="max-w-7xl mx-auto space-y-4 sm:space-y-6">
        
        {/* Tombol Kembali & Header */}
        <div className="flex flex-col space-y-3 sm:space-y-4 mb-4 sm:mb-8">
          <Link href="/" className="text-sm font-medium text-gray-500 hover:text-black transition-colors w-fit flex items-center gap-2">
            <span>←</span> Kembali ke Dashboard
          </Link>
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight">Single Ingredient 🔬</h1>
            <p className="text-gray-500 mt-1 text-sm hidden sm:block">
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