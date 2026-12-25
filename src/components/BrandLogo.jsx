import { useId } from 'react';

export default function BrandLogo({ size = 32 }) {
  const gradId = `tf-compass-${useId().replace(/:/g, '')}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      style={{ display: 'block', flexShrink: 0 }}
    >
      <defs>
        <linearGradient id={gradId} x1="8" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
          <stop stopColor="#2563EB" />
          <stop offset="1" stopColor="#1A73E8" />
        </linearGradient>
      </defs>
      <rect x="4" y="4" width="56" height="56" rx="16" fill={`url(#${gradId})`} />
      <path
        d="M18 46C18 35 28 34 32 28C35 23.5 34 19 42 16"
        stroke="white"
        strokeOpacity="0.35"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <path d="M46 15L22 25.5L31.5 31.5L36.5 42L46 15Z" fill="white" />
      <circle cx="20" cy="45" r="4.5" fill="#34D399" stroke="#1A73E8" strokeWidth="2" />
    </svg>
  );
}
