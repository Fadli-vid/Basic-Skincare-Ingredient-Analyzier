// src/components/feedback/ReviewFaceIcon.tsx
// 5 ekspresi wajah SVG minimalis (skala 1..5) selaras desain referensi SmartSurvey + Dark Mode support
"use client";

export interface RatingLevelMeta {
  value: 1 | 2 | 3 | 4 | 5;
  label: string;
  strokeColor: string;
  fillColor: string;
  badgeClass: string;
}

export const REVIEW_RATING_META: Record<1 | 2 | 3 | 4 | 5, RatingLevelMeta> = {
  1: {
    value: 1,
    label: "Sangat Kurang",
    strokeColor: "#F48A95",
    fillColor: "#E11D48",
    badgeClass:
      "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/70",
  },
  2: {
    value: 2,
    label: "Kurang Puas",
    strokeColor: "#EA5847",
    fillColor: "#E14B32",
    badgeClass:
      "bg-orange-50 dark:bg-orange-950/50 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-800/70",
  },
  3: {
    value: 3,
    label: "Cukup",
    strokeColor: "#F2C98A",
    fillColor: "#EAB308",
    badgeClass:
      "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/70",
  },
  4: {
    value: 4,
    label: "Puas",
    strokeColor: "#A6DF96",
    fillColor: "#22C55E",
    badgeClass:
      "bg-lime-50 dark:bg-lime-950/50 text-lime-700 dark:text-lime-300 border-lime-200 dark:border-lime-800/70",
  },
  5: {
    value: 5,
    label: "Sangat Puas",
    strokeColor: "#8ED6AF",
    fillColor: "#10B981",
    badgeClass:
      "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70",
  },
};

export function getRatingMeta(rating: number): RatingLevelMeta {
  const clamped = Math.max(1, Math.min(5, Math.round(rating))) as
    | 1
    | 2
    | 3
    | 4
    | 5;
  return REVIEW_RATING_META[clamped];
}

export default function ReviewFaceIcon({
  rating,
  selected = false,
  size = 48,
  className = "",
}: {
  rating: 1 | 2 | 3 | 4 | 5;
  selected?: boolean;
  size?: number;
  className?: string;
}) {
  const meta = REVIEW_RATING_META[rating];
  const color = selected ? meta.fillColor : meta.strokeColor;
  const featureColor = selected ? "#FFFFFF" : meta.strokeColor;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 transition-transform duration-150 ${className}`}
    >
      {/* Lingkaran wajah */}
      <circle
        cx="24"
        cy="24"
        r="20.5"
        fill={selected ? color : "transparent"}
        stroke={color}
        strokeWidth="3.2"
      />

      {/* Mata */}
      {rating === 5 ? (
        <>
          <path
            d="M14.5 21.5C15.5 18.8 18.5 18.8 19.5 21.5"
            stroke={featureColor}
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <path
            d="M28.5 21.5C29.5 18.8 32.5 18.8 33.5 21.5"
            stroke={featureColor}
            strokeWidth="2.8"
            strokeLinecap="round"
          />
        </>
      ) : (
        <>
          <circle cx="17.2" cy="20.2" r="2.3" fill={featureColor} />
          <circle cx="30.8" cy="20.2" r="2.3" fill={featureColor} />
        </>
      )}

      {/* Mulut */}
      {rating === 1 && (
        <path
          d="M16 33.5C18.2 28.5 29.8 28.5 32 33.5"
          stroke={featureColor}
          strokeWidth="2.9"
          strokeLinecap="round"
        />
      )}
      {rating === 2 && (
        <path
          d="M17.2 32.2C19.6 29.5 28.4 29.5 30.8 32.2"
          stroke={featureColor}
          strokeWidth="2.9"
          strokeLinecap="round"
        />
      )}
      {rating === 3 && (
        <path
          d="M17.5 31H30.5"
          stroke={featureColor}
          strokeWidth="2.9"
          strokeLinecap="round"
        />
      )}
      {rating === 4 && (
        <path
          d="M16.5 29.2C19 33.4 29 33.4 31.5 29.2"
          stroke={featureColor}
          strokeWidth="2.9"
          strokeLinecap="round"
        />
      )}
      {rating === 5 && (
        <path
          d="M15.2 28.5C17.8 34.4 30.2 34.4 32.8 28.5"
          stroke={featureColor}
          strokeWidth="2.9"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}
