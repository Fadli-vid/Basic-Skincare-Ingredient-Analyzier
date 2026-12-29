// src/components/admin/pusat-ai/usePusatAiAuth.ts
"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";

interface AdminProfile {
  username?: string;
  role?: string;
  permissions?: unknown;
}

const emptySubscribe = () => () => {};

export function usePusatAiAuth(deniedMessage = "Anda tidak memiliki wewenang untuk mengakses Pusat AI.") {
  const router = useRouter();
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const authState = useMemo(() => {
    if (!isHydrated) {
      return {
        status: "loading" as const,
        adminName: "",
        adminRole: "",
        hasBannerPermission: false,
        accessDeniedMessage: "",
      };
    }

    const profileString = sessionStorage.getItem("adminProfile");
    if (!profileString) {
      return {
        status: "unauthenticated" as const,
        adminName: "",
        adminRole: "",
        hasBannerPermission: false,
        accessDeniedMessage: "",
      };
    }

    try {
      const profile = JSON.parse(profileString) as AdminProfile;
      const role = profile.role || "STAFF";
      const isSuperAdmin = role === "SUPERADMIN";
      const isAdmin = role === "ADMIN";
      const permissions = Array.isArray(profile.permissions)
        ? profile.permissions.filter((p): p is string => typeof p === "string")
        : [];
      const hasBannerPerm = isSuperAdmin || permissions.includes("MANAGE_BENNER");

      if (!isSuperAdmin && !isAdmin) {
        return {
          status: "denied" as const,
          adminName: profile.username || "Admin",
          adminRole: role,
          hasBannerPermission: hasBannerPerm,
          accessDeniedMessage: deniedMessage,
        };
      }

      return {
        status: "authorized" as const,
        adminName: profile.username || "Admin",
        adminRole: role,
        hasBannerPermission: hasBannerPerm,
        accessDeniedMessage: "",
      };
    } catch {
      return {
        status: "corrupt" as const,
        adminName: "",
        adminRole: "",
        hasBannerPermission: false,
        accessDeniedMessage: "",
      };
    }
  }, [isHydrated, deniedMessage]);

  useEffect(() => {
    if (authState.status === "corrupt") {
      sessionStorage.clear();
      router.push("/admin/login");
    } else if (authState.status === "unauthenticated") {
      router.push("/admin/login");
    }
  }, [authState.status, router]);

  const handleLogout = () => {
    sessionStorage.clear();
    router.push("/admin/login");
  };

  return { authState, handleLogout, router };
}
