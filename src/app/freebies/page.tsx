"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { format } from "date-fns";
import { X, Gift } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { QuickAddSheet } from "@/components/QuickAddSheet";
import { CenteredSpinner, EmptyState, ErrorState, Spinner } from "@/components/ui";
import { useToast } from "@/components/ToastProvider";
import { apiGet, apiSend } from "@/lib/fetcher";
import { formatINR } from "@/lib/utils";

type FreebieEntry = {
  id: string;
  itemName: string;
  sizeLabel: string;
  unitPrice: number;
  quantity: number;
  value: number;
  recipient: string;
  createdAt: string;
  createdBy: string;
};

type FreebieData = {
  event: { id: string; name: string; status: string } | null;
  entries: FreebieEntry[];
  summary: { count: number; value: number } | null;
};

export default function FreebiesPage() {
  const { data: session, status } = useSession();
  const isOwner = session?.user?.role === "owner";

  if (status === "loading") {
    return (
      <AppShell title="Freebies">
        <CenteredSpinner label="Loading…" />
      </AppShell>
    );
  }

  if (!isOwner) {
    return (
      <AppShell title="Freebies">
        <EmptyState
          title="Owner access only"
          hint="Only the owner can manage freebies."
        />
      </AppShell>
    );
  }

  return (
    <AppShell title="Freebies">
      <Suspense fallback={<CenteredSpinner label="Loading…" />}>
        <FreebiesContent />
      </Suspense>
    </AppShell>
  );
}

function FreebiesContent() {
  const params = useSearchParams();
  const eventIdParam = params.get("eventId");
  const qc = useQueryClient();
  const toast = useToast();

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["freebies", eventIdParam ?? "active"],
    queryFn: () => {
      const url = eventIdParam ? `/api/freebies?eventId=${eventIdParam}` : "/api/freebies";
      return apiGet<FreebieData>(url);
    },
  });

  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function handleDelete(id: string) {
    setDeletingId(id);
    try {
      await apiSend(`/api/freebies/${id}`, "DELETE");
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["freebies"] }),
        qc.invalidateQueries({ queryKey: ["dashboard"] }),
        qc.invalidateQueries({ queryKey: ["events"] }),
      ]);
      toast.success("Entry deleted");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't delete.");
    } finally {
      setDeletingId(null);
      setConfirmingDeleteId(null);
    }
  }

  if (isLoading) {
    return <CenteredSpinner label="Loading freebies…" />;
  }

  if (isError) {
    return <ErrorState message="Couldn't load freebies." onRetry={() => refetch()} />;
  }

  if (!data) return null;

  if (!data.event) {
    return (
      <div>
        <EmptyState
          icon={<Gift size={40} />}
          title="No event running"
          hint="Start an event to record freebies."
        />
        <Link href="/events" className="btn-primary mt-3 px-6 py-3">
          Go to events
        </Link>
      </div>
    );
  }

  const isActive = data.event.status === "active";

  return (
    <div className="space-y-4">
      {/* Event info */}
      <div className="card p-4">
        <h2 className="text-sm font-semibold">{data.event.name}</h2>
        <p className="text-xs text-ink/50">
          Status: <span className="capitalize">{data.event.status}</span>
        </p>
      </div>

      {/* Summary */}
      {data.summary && (
        <div className="card p-4">
          <h2 className="mb-3 text-sm font-semibold text-ink/60">Summary</h2>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm text-ink/60">Items given away</span>
              <span className="nums text-sm font-semibold text-ink">
                {data.summary.count}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-ink/60">Value at menu price</span>
              <span className="nums text-sm font-semibold text-ink">
                {formatINR(data.summary.value)}
              </span>
            </div>
          </div>
          <p className="mt-2 text-xs text-ink/40">
            Not counted in sales or net.
          </p>
        </div>
      )}

      {/* Add freebie button (active events only) */}
      {isActive && (
        <button
          onClick={() => setQuickAddOpen(true)}
          className="btn-primary w-full py-3"
        >
          Add freebie
        </button>
      )}

      {/* Entries */}
      {data.entries.length > 0 && (
        <div className="card divide-y divide-black/5 overflow-hidden">
          <div className="bg-black/[0.02] px-4 py-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-ink/40">
              Entries
            </h2>
          </div>
          {data.entries.map((entry) => (
            <div key={entry.id} className="px-4 py-3">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">
                    {entry.quantity} × {entry.itemName} ({entry.sizeLabel})
                  </p>
                  <p className="text-xs text-ink/50">
                    Given to {entry.recipient}
                  </p>
                  <p className="text-xs text-ink/50">
                    {format(new Date(entry.createdAt), "d MMM, h:mm a")} · {entry.createdBy}
                  </p>
                </div>
                <span className="nums shrink-0 text-base font-bold">
                  {formatINR(entry.value)}
                </span>
                {confirmingDeleteId === entry.id ? (
                  <span className="flex shrink-0 items-center gap-1">
                    <button
                      onClick={() => setConfirmingDeleteId(null)}
                      disabled={deletingId === entry.id}
                      className="rounded-md px-2 py-1 text-xs font-medium text-ink/60"
                    >
                      Keep
                    </button>
                    <button
                      onClick={() => handleDelete(entry.id)}
                      disabled={deletingId === entry.id}
                      className="rounded-md bg-money-negative px-2 py-1 text-xs font-semibold text-white"
                    >
                      {deletingId === entry.id ? "…" : "Delete"}
                    </button>
                  </span>
                ) : (
                  <button
                    onClick={() => setConfirmingDeleteId(entry.id)}
                    aria-label="Delete entry"
                    className="shrink-0 p-1 text-ink/30 hover:text-money-negative"
                  >
                    <X size={18} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {quickAddOpen && (
        <QuickAddSheet
          event={{ id: data.event.id, name: data.event.name }}
          initialTab="freebie"
          onClose={() => setQuickAddOpen(false)}
        />
      )}
    </div>
  );
}
