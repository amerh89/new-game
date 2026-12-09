'use client';

import dynamic from 'next/dynamic';

function BootScreen() {
  return (
    <div className="loading">
      <div className="logo">SPACE CADET</div>
      <div className="logo-sub">GALACTIC REMASTER</div>
      <div className="bar">
        <div style={{ width: '20%' }} />
      </div>
      <div className="load-msg">Initialising flight systems…</div>
    </div>
  );
}

const SpaceCadet = dynamic(() => import('@/components/space-cadet'), {
  ssr: false,
  loading: () => <BootScreen />,
});

export default function Page() {
  return <SpaceCadet />;
}
