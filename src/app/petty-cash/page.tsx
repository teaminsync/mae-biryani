"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { format } from "date-fns";
import { X, Banknote } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { CenteredSpinner, EmptyState, ErrorState, Spinner } from "@/components/ui";
import { useToast } from "@/components/ToastProvider";
import { apiGet, apiSend } from "@/lib/fetcher";
import { formatINR, cn } from "@/lib/utils";
import { useSession } from "next-auth/react";

type PettyCashEntry = {
  id: string;
  amount: number;
  note: string;
  createdAt: string;
  createdBy: string;
};

type PettyCashData = {
  event: { id: string; name: string; status: string } | null;
  entries: PettyCashEntry[];
  summary: {
    cashSales: number;
    upiSales: number;
    unrecordedSales: number;
    pettyCash: number;
    cashInHand: number;
  } | null;
};

export default function PettyCashPage() {
  const { data: session, status } = useSession();
  const isOwner = session?.user?.role === "owner";

  if (status === "loading") {
    return (
      <AppShell title="Petty cash">
        <CenteredSpinner label="Loading…" />
      </AppShell>
    );
  }

  if (!isOwner) {
    return (
      <AppShell title="Petty cash">
        <EmptyState
          title="Owner access only"
          hint="Only the owner can manage petty cash."
        />
      </AppShell>
    );
  }

  return (
    <AppShell title="Petty cash">
      <Suspense fallback={<CenteredSpinner label="Loading…" />}>
        <PettyCashContent />
      </Suspense>
    </AppShell>
  );
}

function PettyCashContent() {
  const params = useSearchParams();
  const eventIdParam = params.get("eventId");
  const qc = useQueryClient();
  const toast = useToast();

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["petty-cash", eventIdParam ?? "active"],
    queryFn: () => {
      const url = eventIdParam ? `/api/petty-cash?eventId=${eventIdParam}` : "/api/petty-cash";
      return apiGet<PettyCashData>(url);
    },
  });

  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function handleSave() {
    const amountNum = parseFloat(amount);
    if (Number.isNaN(amountNum) || amountNum <= 0 || !note.trim()) {
      toast.error("Enter a valid amount and note.");
      return;
    }

    setSaving(true);
    try {
      await apiSend("/api/petty-cash", "POST", { amount: amountNum, note: note.trim() });
      setAmount("");
      setNote("");
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["petty-cash"] }),
        qc.invalidateQueries({ queryKey: ["dashboard"] }),
        qc.invalidateQueries({ queryKey: ["events"] }),
      ]);
      toast.success("Petty cash recorded");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    setDeletingId(id);
    try {
      await apiSend(`/api/petty-cash/${id}`, "DELETE");
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["petty-cash"] }),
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
    return <CenteredSpinner label="Loading petty cash…" />;
  }

  if (isError) {
    return <ErrorState message="Couldn't load petty cash." onRetry={() => refetch()} />;
  }

  if (!data) return null;

  if (!data.event) {
    return (
      <div>
        <EmptyState
          icon={<Banknote size={40} />}
          title="No event running"
          hint="Start an event to record petty cash."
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
          <h2 className="mb-3 text-sm font-semibold text-ink/60">Cash position</h2>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm text-ink/60">Cash sales</span>
              <span className="nums text-sm font-semibold text-ink">
                {formatINR(data.summary.cashSales)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-ink/60">Petty cash given out</span>
              <span className="nums text-sm font-semibold text-money-negative">
                − {formatINR(data.summary.pettyCash)}
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-black/10 pt-2">
              <span className="text-sm font-bold text-ink">Cash in hand</span>
              <span
                className={cn(
                  "nums text-lg font-extrabold",
                  data.summary.cashInHand < 0 ? "text-money-negative" : "text-ink"
                )}
              >
                {formatINR(data.summary.cashInHand)}
              </span>
            </div>
          </div>
          <p className="mt-2 text-xs text-ink/40">
            UPI sales are not counted as cash.
          </p>
        </div>
      )}

      {/* Form (active events only) */}
      {isActive ? (
        <div className="card p-4">
          <h2 className="mb-3 text-sm font-semibold text-ink/60">Record petty cash</h2>
          <div className="space-y-3">
            <div>
              <label className="label">Amount in rupees</label>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="e.g. 50"
                className="input nums"
              />
            </div>
            <div>
              <label className="label">To whom / for what</label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Food for helper"
                className="input"
              />
            </div>
            <button
              onClick={handleSave}
              disabled={saving || !amount.trim() || !note.trim()}
              className="btn-primary w-full py-3"
            >
              {saving ? <Spinner className="text-white" /> : "Record petty cash"}
            </button>
          </div>
        </div>
      ) : (
        <div className="card p-4">
          <p className="text-sm text-ink/60">
            Petty cash can only be added while the event is running.
          </p>
        </div>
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
            <div key={entry.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{entry.note}</p>
                <p className="text-xs text-ink/50">
                  {format(new Date(entry.createdAt), "d MMM, h:mm a")} · {entry.createdBy}
                </p>
              </div>
              <span className="nums shrink-0 text-base font-bold">
                {formatINR(entry.amount)}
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
          ))}
        </div>
      )}
    </div>
  );
}
