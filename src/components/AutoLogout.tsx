// src/components/AutoLogout.tsx
"use client";

import { useEffect, useRef, useCallback } from "react";
import { signOut, useSession } from "next-auth/react";
import { usePathname } from "next/navigation";

const SESSION_CHECK_INTERVAL_MS = 15 * 60 * 1000; // Cek validitas sesi tiap 15 menit saat tab aktif
const VISIBILITY_CHECK_COOLDOWN_MS = 60 * 1000; // Hindari cek berulang saat user cepat bolak-balik tab

/**
 * Penjaga validitas sesi login:
 * - Tidak lagi memaksa logout otomatis karena idle 15 menit.
 * - Sesi mengikuti masa berlaku JWT di server (7 hari).
 * - Hanya memanggil signOut jika server secara eksplisit mengembalikan HTTP 200
 *   dengan sesi kosong (mis. user dihapus admin atau token sudah kedaluwarsa),
 *   BUKAN karena error jaringan / cold start / server sementara tidak merespons.
 */
export default function AutoLogout() {
  const { status } = useSession();
  const pathname = usePathname();
  const checkIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastCheckAtRef = useRef<number>(0);
  const isCheckingRef = useRef<boolean>(false);
  const isLoggingOutRef = useRef<boolean>(false);

  const performLogout = useCallback(() => {
    if (isLoggingOutRef.current) return;
    isLoggingOutRef.current = true;
    signOut({ callbackUrl: "/" });
  }, []);

  const checkSessionValidity = useCallback(async () => {
    if (pathname?.startsWith("/admin")) return;
    if (isCheckingRef.current || isLoggingOutRef.current) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return;

    isCheckingRef.current = true;
    lastCheckAtRef.current = Date.now();

    try {
      const res = await fetch("/api/auth/session", { cache: "no-store" });
      if (!res.ok) return;

      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) return;

      const data = await res.json();
      // Logout hanya jika server mengonfirmasi sesi valid-kosong (user dihapus / token expired)
      if (!data || typeof data !== "object" || !data.user) {
        performLogout();
      }
    } catch {
      // Abaikan error jaringan/offline agar user tidak ter-logout prematur
    } finally {
      isCheckingRef.current = false;
    }
  }, [performLogout, pathname]);

  useEffect(() => {
    if (status === "authenticated") {
      isLoggingOutRef.current = false;
    }
    if (status !== "authenticated") return;
    if (pathname?.startsWith("/admin")) return;

    const handleVisibilityChange = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastCheckAtRef.current < VISIBILITY_CHECK_COOLDOWN_MS) return;
      void checkSessionValidity();
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    checkIntervalRef.current = setInterval(() => {
      if (document.visibilityState === "visible") {
        void checkSessionValidity();
      }
    }, SESSION_CHECK_INTERVAL_MS);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (checkIntervalRef.current) clearInterval(checkIntervalRef.current);
    };
  }, [status, checkSessionValidity, pathname]);

  return null;
}
