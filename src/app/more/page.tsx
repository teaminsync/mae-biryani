"use client";

import Link from "next/link";
import { signOut, useSession } from "next-auth/react";
import {
  UtensilsCrossed,
  Wallet,
  LogOut,
  MapPin,
  Phone,
  ChevronRight,
  CalendarDays,
  Banknote,
  Gift,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { BRAND } from "@/lib/brand";

export default function MorePage() {
  const { data: session } = useSession();
  const isOwner = session?.user?.role === "owner";

  return (
    <AppShell title="More">
      <div className="space-y-4">
        {isOwner && (
          <div className="card divide-y divide-black/5 overflow-hidden">
            <MoreLink
              href="/events"
              icon={<CalendarDays size={20} />}
              label="Events"
              hint="Pop-ups and stalls: start, close, report"
            />
            <MoreLink
              href="/menu"
              icon={<UtensilsCrossed size={20} />}
              label="Manage Menu"
              hint="Add items, edit prices, hide/show"
            />
            <MoreLink
              href="/expenses"
              icon={<Wallet size={20} />}
              label="Expenses"
              hint="Log ingredients, stall fees, staff, transport"
            />
            <MoreLink
              href="/petty-cash"
              icon={<Banknote size={20} />}
              label="Petty cash"
              hint="Cash handed out during an event"
            />
            <MoreLink
              href="/freebies"
              icon={<Gift size={20} />}
              label="Freebies"
              hint="Items given away during an event"
            />
          </div>
        )}

        {/* Business details */}
        <div className="card space-y-3 p-4">
          <h2 className="text-sm font-semibold text-ink/60">
            {BRAND.name}
          </h2>
          <Detail
            icon={<MapPin size={16} />}
            text={BRAND.location}
          />
          <Detail icon={<Phone size={16} />} text={BRAND.phone} />
        </div>

        {/* Account */}
        <div className="card p-4">
          <div className="mb-3">
            <p className="text-sm font-medium">{session?.user?.name}</p>
            <p className="text-xs text-ink/50">
              {session?.user?.email} · {isOwner ? "Owner" : "Staff"}
            </p>
          </div>
          <button
            onClick={() => signOut({ callbackUrl: "/login" })}
            className="btn-ghost w-full py-3 text-money-negative"
          >
            <LogOut size={18} /> Log out
          </button>
        </div>
      </div>
    </AppShell>
  );
}

function MoreLink({
  href,
  icon,
  label,
  hint,
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
  hint: string;
}) {
  return (
    <Link
      href={href}
      className="flex items-center gap-3 px-4 py-3.5 transition hover:bg-black/[0.02]"
    >
      <span className="text-brand">{icon}</span>
      <span className="flex-1">
        <span className="block text-sm font-semibold">{label}</span>
        <span className="block text-xs text-ink/50">{hint}</span>
      </span>
      <ChevronRight size={18} className="text-ink/30" />
    </Link>
  );
}

function Detail({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <div className="flex items-start gap-2 text-sm text-ink/70">
      <span className="mt-0.5 text-ink/40">{icon}</span>
      <span>{text}</span>
    </div>
  );
}
