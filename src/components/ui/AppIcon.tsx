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
  home: "fluent-emoji-flat:house",
  user: "fluent-emoji-flat:bust-in-silhouette",

  // Analisis, Medis, & Produk
  target: "fluent-emoji-flat:bullseye",
  scale: "fluent-emoji-flat:balance-scale",
  shoppingBags: "fluent-emoji-flat:shopping-bags",
  camera: "fluent-emoji-flat:camera",
  cameraFlash: "fluent-emoji-flat:camera-with-flash",
  folder: "fluent-emoji-flat:file-folder",
  picture: "fluent-emoji-flat:framed-picture",
  memo: "fluent-emoji-flat:memo",
  pencil: "fluent-emoji-flat:pencil",
  search: "fluent-emoji-flat:magnifying-glass-tilted-left",
  pin: "fluent-emoji-flat:pushpin",
  crown: "fluent-emoji-flat:crown",
  package: "fluent-emoji-flat:package",
  medalGold: "fluent-emoji-flat:1st-place-medal",
  medalSilver: "fluent-emoji-flat:2nd-place-medal",
  medalBronze: "fluent-emoji-flat:3rd-place-medal",
  construction: "fluent-emoji-flat:construction",
  crossMark: "fluent-emoji-flat:cross-mark",
  stethoscope: "fluent-emoji-flat:stethoscope",
  pill: "fluent-emoji-flat:pill",
  shower: "fluent-emoji-flat:shower",
  label: "fluent-emoji-flat:label",
  ruler: "fluent-emoji-flat:straight-ruler",
  baby: "fluent-emoji-flat:baby",
  pregnant: "fluent-emoji-flat:pregnant-woman",
  nursing: "fluent-emoji-flat:breast-feeding",
  heartPurple: "fluent-emoji-flat:purple-heart",
  bandage: "fluent-emoji-flat:adhesive-bandage",
  cake: "fluent-emoji-flat:birthday-cake",
  gift: "fluent-emoji-flat:wrapped-gift",
  flagRed: "fluent-emoji-flat:triangular-flag",
  question: "fluent-emoji-flat:red-question-mark",
  globe: "fluent-emoji-flat:globe-showing-europe-africa",
  trash: "fluent-emoji-flat:wastebasket",
  refresh: "fluent-emoji-flat:counterclockwise-arrows-button",

  // Profil & Kondisi Kulit
  smile: "fluent-emoji-flat:smiling-face-with-smiling-eyes",
  desert: "fluent-emoji-flat:desert",
  yinYang: "fluent-emoji-flat:yin-yang",
  hourglass: "fluent-emoji-flat:hourglass-not-done",
  brick: "fluent-emoji-flat:brick",
  tornado: "fluent-emoji-flat:tornado",
  thinking: "fluent-emoji-flat:thinking-face",
  thermometer: "fluent-emoji-flat:thermometer",
  lock: "fluent-emoji-flat:locked",
  redCircle: "fluent-emoji-flat:red-circle",

  // Bendera Regulasi (circle-flags agar tampil konsisten di Windows/macOS/Android/iOS)
  flagID: "circle-flags:id",
  flagEU: "circle-flags:eu",
  flagUS: "circle-flags:us",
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
