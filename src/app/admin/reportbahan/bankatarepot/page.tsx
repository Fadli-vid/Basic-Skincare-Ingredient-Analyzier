// src/app/admin/reportbahan/bankatarepot/page.tsx
"use client";

import { useMemo, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import AdminHeader from "@/components/admin/AdminHeader";
import AppIcon from "@/components/ui/AppIcon";

const emptySubscribe = () => () => {};

export default function BankKataReportPage() {
  const router = useRouter();
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const profile = useMemo(() => {
    if (!isHydrated) return { username: "Admin", role: "STAFF" };
    try {
      const raw = sessionStorage.getItem("adminProfile");
      if (!raw) return { username: "Admin", role: "STAFF" };
      const parsed = JSON.parse(raw) as { username?: string; role?: string };
      return {
        username: parsed.username || "Admin",
        role: parsed.role || "STAFF",
      };
    } catch {
      return { username: "Admin", role: "STAFF" };
    }
  }, [isHydrated]);

  const handleLogout = () => {
    sessionStorage.removeItem("isAdminAuth");
    sessionStorage.removeItem("adminProfile");
    router.push("/admin/login");
  };

  return (
    <div className="min-h-screen gradient-mesh-bg relative overflow-x-clip p-3 sm:p-5 md:p-8">
      <div className="max-w-7xl mx-auto space-y-4 sm:space-y-5 relative z-10">
        <AdminHeader
          adminName={profile.username}
          adminRole={profile.role}
          onLogout={handleLogout}
          showNav={false}
        />

        <div>
          <Link
            href="/admin/reportbahan"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold bg-white/90 dark:bg-slate-900/90 text-slate-600 dark:text-slate-300 border border-slate-200/85 dark:border-slate-800 hover:border-teal-300 dark:hover:border-teal-700 hover:text-teal-700 dark:hover:text-teal-300 shadow-xs transition-all"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Kembali ke Pusat Tinjauan</span>
          </Link>
        </div>

        <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl rounded-2xl sm:rounded-3xl shadow-sm border border-slate-200/85 dark:border-slate-800 p-10 sm:p-14 text-center space-y-3">
          <AppIcon name="construction" size={42} className="mx-auto" />
          <h1 className="text-lg sm:text-xl font-black text-slate-900 dark:text-slate-100">
            Bank Kata Laporan
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
            Halaman pengelolaan bank kata laporan sedang dalam tahap pengembangan dan belum diaktifkan.
          </p>
        </div>
      </div>
    </div>
  );
}
