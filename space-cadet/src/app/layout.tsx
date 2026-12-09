import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '@fontsource/orbitron/500.css';
import '@fontsource/orbitron/600.css';
import '@fontsource/orbitron/700.css';
import '@fontsource/orbitron/800.css';
import '@fontsource/orbitron/900.css';
import '@fontsource/share-tech-mono/400.css';
import './globals.css';

export const metadata: Metadata = {
  applicationName: 'Space Cadet',
  title: 'Space Cadet — Galactic Remaster',
  description: 'SPACE CADET — GALACTIC REMASTER: a modern 3D space pinball with missions, ranks and multiball.',
  appleWebApp: {
    capable: true,
    title: 'Space Cadet',
    statusBarStyle: 'black-translucent',
  },
  formatDetection: { telephone: false },
  icons: {
    icon: [{ url: '/icon.svg', type: 'image/svg+xml' }],
    apple: [{ url: '/icon-192.png', sizes: '192x192' }],
  },
  other: { 'mobile-web-app-capable': 'yes' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: '#03040a',
};

/** Paint the saved table theme before React loads, so the menus don't flash the default cyan. */
const themeScript = `(function(){try{var p=JSON.parse(localStorage.getItem('scgr.profile.v1')||'{}');var id=p.settings&&p.settings.theme;var t={nebula:['#29e3ff','#7a5cff','#ff3df2'],solar:['#ffb02e','#ff4b1f','#ffe66a'],emerald:['#3dffa8','#00b3ff','#d6ff3d'],crimson:['#ff2d55','#ff7a2f','#ffd0dc'],synthwave:['#ff3df2','#29e3ff','#ffe14d'],voidgold:['#ffcf3a','#ffffff','#ff9d00']};var c=t[id]||t.nebula;var s=document.documentElement.style;s.setProperty('--c1',c[0]);s.setProperty('--c2',c[1]);s.setProperty('--c3',c[2]);}catch(e){}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
