"use client";

import { BottomNav } from "./BottomNav";
import { ActiveEventBanner } from "./ActiveEventBanner";

export function AppShell({
  title,
  right,
  children,
  /** Extra bottom padding when a page pins its own footer (e.g. order total). */
  footerSpace = false,
  /** Show "No event running" hint when no event is active. */
  showNoEventHint = false,
}: {
  title: string;
  right?: React.ReactNode;
  children: React.ReactNode;
  footerSpace?: boolean;
  showNoEventHint?: boolean;
}) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-2xl flex-col md:max-w-3xl lg:max-w-5xl">
      <header className="sticky top-0 z-30 border-b border-black/10 bg-white/95 backdrop-blur">
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <h1 className="text-lg font-bold tracking-tight">{title}</h1>
          {right}
        </div>
        <ActiveEventBanner showWhenNone={showNoEventHint} />
      </header>

      <main
        className="flex-1 px-4 py-4"
        style={{
          paddingBottom: footerSpace
            ? "calc(180px + env(safe-area-inset-bottom))"
            : "calc(76px + env(safe-area-inset-bottom))",
        }}
      >
        {children}
      </main>

      <BottomNav />
    </div>
  );
}
