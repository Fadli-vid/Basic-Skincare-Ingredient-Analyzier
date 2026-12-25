// src/components/ui/AppIcon.tsx
"use client";

import { Icon } from "@iconify/react";

/**
 * Daftar preset icon berwarna yang konsisten di seluruh platform (Windows/Android/iOS/Mac)
 * Menggunakan set gratis `fluent-emoji-flat` (full color) & `solar` (bold duotone).
 */
export const APP_ICONS = {
  // Fitur & Analisis
  dna: "fluent-emoji-flat:dna",
  shield: "fluent-emoji-flat:shield",
  chart: "fluent-emoji-flat:bar-chart",
  bolt: "fluent-emoji-flat:high-voltage",
  sparkles: "fluent-emoji-flat:sparkles",
  microscope: "fluent-emoji-flat:microscope",
  testTube: "fluent-emoji-flat:test-tube",
  robot: "fluent-emoji-flat:robot",

  // Produk Skincare
  bubbles: "fluent-emoji-flat:bubbles",
  droplet: "fluent-emoji-flat:droplet",
  sun: "fluent-emoji-flat:sun",
  lotion: "fluent-emoji-flat:lotion-bottle",
  herb: "fluent-emoji-flat:herb",
  seedling: "fluent-emoji-flat:seedling",

  // Status & Peringatan
  warning: "fluent-emoji-flat:warning",
  alert: "fluent-emoji-flat:police-car-light",
  check: "fluent-emoji-flat:check-mark-button",
  prohibited: "fluent-emoji-flat:prohibited",
  info: "fluent-emoji-flat:information",
  bulb: "fluent-emoji-flat:light-bulb",

  // Navigasi & Admin
  books: "fluent-emoji-flat:books",
  cart: "fluent-emoji-flat:shopping-cart",
  star: "fluent-emoji-flat:star",
  brain: "fluent-emoji-flat:brain",
  bug: "fluent-emoji-flat:bug",
  coin: "fluent-emoji-flat:coin",
  fire: "fluent-emoji-flat:fire",
  wave: "fluent-emoji-flat:waving-hand",
  clipboard: "fluent-emoji-flat:clipboard",
  link: "fluent-emoji-flat:link",
  moon: "fluent-emoji-flat:crescent-moon",
  gear: "fluent-emoji-flat:gear",
  creditCard: "fluent-emoji-flat:credit-card",
  clock: "fluent-emoji-flat:three-oclock",
  door: "fluent-emoji-flat:door",
} as const;

export type AppIconName = keyof typeof APP_ICONS | (string & {});

interface AppIconProps {
  name: AppIconName;
  size?: number | string;
  className?: string;
  label?: string;
}

/**
 * Komponen wrapper icon berwarna (Iconify).
 * Contoh:
 *   <AppIcon name="dna" size={24} />
 *   <AppIcon name="solar:shield-check-bold-duotone" size={20} className="text-teal-600" />
 */
export default function AppIcon({
  name,
  size = 20,
  className = "",
  label,
}: AppIconProps) {
  const iconId = name in APP_ICONS ? APP_ICONS[name as keyof typeof APP_ICONS] : name;

  return (
    <Icon
      icon={iconId}
      width={size}
      height={size}
      className={`inline-block shrink-0 ${className}`.trim()}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  );
}
