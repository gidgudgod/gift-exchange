import { Suspense } from 'react';
import { HomeWizard } from '@/components/home/HomeWizard';

function HomeWizardFallback() {
  return (
    <div className="min-h-dvh bg-bone-cream text-ink">
      <header className="mx-auto w-full max-w-md px-4 py-4 flex items-center justify-between">
        <span className="min-h-11 inline-flex items-center text-[17px] sm:text-[18px] font-bold tracking-[-0.015em] text-ink">
          Gift Exchange
        </span>
        <span className="rounded-3xl bg-sand px-3 py-1 font-mono text-xs font-medium tabular-nums text-ink">
          4 MODES
        </span>
      </header>
      <main className="mx-auto w-full max-w-md px-4 pt-2 pb-12" />
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<HomeWizardFallback />}>
      <HomeWizard />
    </Suspense>
  );
}
