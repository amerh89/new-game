'use client';

import { useId } from 'react';

/** Rank insignia: chevrons plus a star for every three ranks. */
export function RankBadge({ rank }: { rank: number }) {
  const id = `rg${useId().replace(/:/g, '')}`;
  const chev = Math.min(3, (rank % 3) + 1);
  const stars = Math.floor(rank / 3);
  return (
    <svg viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff2b8" />
          <stop offset="1" stopColor="#ffb300" />
        </linearGradient>
      </defs>
      <path d="M20 2 L36 9 L36 22 C36 31 28 36 20 39 C12 36 4 31 4 22 L4 9 Z" fill="rgba(20,16,4,0.8)" stroke={`url(#${id})`} strokeWidth="2" />
      {Array.from({ length: chev }, (_, i) => (
        <path
          key={i}
          d={`M11 ${26 - i * 5} L20 ${21 - i * 5} L29 ${26 - i * 5}`}
          fill="none"
          stroke={`url(#${id})`}
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
      {Array.from({ length: stars }, (_, i) => (
        <circle key={i} cx={20 + (i - (stars - 1) / 2) * 7} cy="9.5" r="2.2" fill="#fff6c8" />
      ))}
    </svg>
  );
}
