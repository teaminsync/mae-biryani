"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/fetcher";

type ActiveEventData = {
  event: {
    id: string;
    name: string;
    location: string;
  } | null;
};

export function ActiveEventBanner({ showWhenNone = false }: { showWhenNone?: boolean }) {
  const { data: session } = useSession();
  const isOwner = session?.user?.role === "owner";

  const { data } = useQuery({
    queryKey: ["events", "active"],
    queryFn: () => apiGet<ActiveEventData>("/api/events/active"),
    refetchInterval: 60_000,
  });

  if (!data) return null;

  if (data.event) {
    const content = (
      <div className="flex items-center gap-2 border-b border-black/10 bg-brand/5 px-4 py-2 text-sm">
        <span className="h-2 w-2 shrink-0 rounded-full bg-brand" />
        <span className="font-medium text-brand">
          {data.event.name}
        </span>
        {data.event.location && (
          <>
            <span className="text-ink/30">·</span>
            <span className="text-ink/60">{data.event.location}</span>
          </>
        )}
      </div>
    );

    if (isOwner) {
      return <Link href="/events">{content}</Link>;
    }
    return content;
  }

  if (showWhenNone) {
    return (
      <div className="border-b border-black/10 bg-black/[0.02] px-4 py-2 text-center text-xs text-ink/40">
        No event running - orders are saved without an event
      </div>
    );
  }

  return null;
}
