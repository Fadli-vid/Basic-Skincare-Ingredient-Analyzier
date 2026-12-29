// src/components/admin/reportbahan/UserMismatchTab.tsx
// Tab 2 Pusat Tinjauan: Laporan Pengguna (Keluhan Ketidaksesuaian Data Bahan)
"use client";

import { motion } from "framer-motion";
import { Eye } from "lucide-react";
import AppIcon from "@/components/ui/AppIcon";
import type { MismatchReport } from "./types";

interface UserMismatchTabProps {
  groupedMismatch: Record<string, MismatchReport[]>;
  mismatchAliases: Record<string, string>;
  trimmedSearch: string;
  onSelectIngredient: (ingredientName: string) => void;
}

const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.025 } },
};

const itemVariants = {
  hidden: { opacity: 0, y: 6 },
  visible: { opacity: 1, y: 0 },
};

export default function UserMismatchTab({
  groupedMismatch,
  mismatchAliases,
  trimmedSearch,
  onSelectIngredient,
}: UserMismatchTabProps) {
  const entries = Object.entries(groupedMismatch);
  const filteredEntries = entries.filter(([ingredientName, reports]) => {
    if (!trimmedSearch) return true;
    const sq = trimmedSearch.toLowerCase();
    if (ingredientName.toLowerCase().includes(sq)) return true;
    const aliases = mismatchAliases[ingredientName.toLowerCase()];
    if (aliases && aliases.toLowerCase().includes(sq)) return true;
    return reports.some((r) => r.reason.toLowerCase().includes(sq));
  });

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2 }}
    >
      {entries.length === 0 ? (
        <div className="text-center py-16 bg-slate-50/70 dark:bg-slate-950/40 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 space-y-2">
          <AppIcon name="check" size={36} className="mx-auto" />
          <p className="text-sm font-black text-slate-800 dark:text-slate-200">
            Tidak Ada Keluhan Bahan
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Seluruh data kamus bahan saat ini bebas dari laporan ketidaksesuaian.
          </p>
        </div>
      ) : filteredEntries.length === 0 ? (
        <div className="text-center py-16 bg-slate-50/70 dark:bg-slate-950/40 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 space-y-2">
          <AppIcon name="search" size={34} className="mx-auto opacity-75" />
          <p className="text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300">
            Tidak ada keluhan yang cocok dengan &quot;{trimmedSearch}&quot;.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto custom-scrollbar rounded-2xl border border-slate-200/90 dark:border-slate-800">
          <table className="w-full text-left text-xs sm:text-sm text-slate-700 dark:text-slate-300">
            <thead className="bg-slate-50 dark:bg-slate-800/90 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-bold border-b border-slate-200/90 dark:border-slate-800">
              <tr>
                <th className="px-4 py-3 whitespace-nowrap">
                  Nama Bahan (INCI)
                </th>
                <th className="px-4 py-3 text-center whitespace-nowrap">
                  Total Keluhan
                </th>
                <th className="px-4 py-3 text-right whitespace-nowrap">
                  Tindakan
                </th>
              </tr>
            </thead>
            <motion.tbody
              variants={containerVariants}
              initial="hidden"
              animate="visible"
              className="divide-y divide-slate-100 dark:divide-slate-800/80 bg-white dark:bg-slate-900"
            >
              {filteredEntries.map(([ingredientName, reports]) => (
                <motion.tr
                  variants={itemVariants}
                  key={ingredientName}
                  onClick={() => onSelectIngredient(ingredientName)}
                  className="hover:bg-rose-50/35 dark:hover:bg-rose-950/20 transition-colors cursor-pointer group"
                >
                  <td className="px-4 py-3.5 font-bold text-slate-900 dark:text-slate-100 group-hover:text-rose-700 dark:group-hover:text-rose-300 capitalize">
                    {ingredientName}
                  </td>
                  <td className="px-4 py-3.5 text-center whitespace-nowrap">
                    <span className="inline-block bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 px-2.5 py-0.5 rounded-full font-black text-[11px] border border-rose-200/80 dark:border-rose-800 tabular-nums">
                      {reports.length} Keluhan
                    </span>
                  </td>
                  <td className="px-4 py-3.5 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectIngredient(ingredientName);
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-teal-300 dark:hover:border-teal-700 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Tinjau</span>
                    </button>
                  </td>
                </motion.tr>
              ))}
            </motion.tbody>
          </table>
        </div>
      )}
    </motion.div>
  );
}
