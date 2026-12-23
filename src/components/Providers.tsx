// src/components/Providers.tsx
"use client";

import { SessionProvider } from "next-auth/react";
import { DeepResearchProvider } from "./DeepResearchProvider";

export default function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider
      refetchInterval={10 * 60}
      refetchOnWindowFocus={true}
    >
      <DeepResearchProvider>{children}</DeepResearchProvider>
    </SessionProvider>
  );
}
