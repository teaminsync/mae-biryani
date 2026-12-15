"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { Plus, X, Trash2, CalendarDays, Pencil } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import {
  CenteredSpinner,
  EmptyState,
  ErrorState,
  Spinner,
} from "@/components/ui";
import { useToast } from "@/components/ToastProvider";
import { apiGet, apiSend } from "@/lib/fetcher";
import { formatINR, cn, todayLocal } from "@/lib/utils";
import type { EventItem } from "@/lib/types";

export default function EventsPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["events"],
    queryFn: () => apiGet<{ events: EventItem[] }>("/api/events"),
  });

  const [draft, setDraft] = useState<EventItem | null>(null);
  const [creating, setCreating] = useState(false);

  const forbidden = error instanceof Error && /owner/i.test(error.message);

  if (forbidden) {
    return (
      <AppShell title="Events">
        <EmptyState
          title="Owner access only"
          hint="Only the owner can manage events."
        />
      </AppShell>
    );
  }

  const grouped = {
    active: data?.events.filter((e) => e.status === "active") ?? [],
    planned: data?.events.filter((e) => e.status === "planned") ?? [],
    closed: data?.events.filter((e) => e.status === "closed") ?? [],
  };

  async function handleStatusAction(event: EventItem, action: "start" | "close" | "reopen") {
    const statusMap = { start: "active", close: "closed", reopen: "active" } as const;
    const newStatus = statusMap[action];

    try {
      await apiSend(`/api/events/${event.id}`, "PATCH", { status: newStatus });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["events"] }),
        qc.invalidateQueries({ queryKey: ["orders"] }),
        qc.invalidateQueries({ queryKey: ["expenses"] }),
        qc.invalidateQueries({ queryKey: ["dashboard"] }),
      ]);
      toast.success(`Event ${action === "start" ? "started" : action === "close" ? "closed" : "reopened"}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't update the event.");
    }
  }

  return (
    <AppShell
      title="Events"
      right={
        <button
          onClick={() => {
            setCreating(true);
            setDraft(null);
          }}
          className="btn-primary px-3 py-2 text-sm"
        >
          <Plus size={16} /> Add
        </button>
      }
    >
      {isLoading ? (
        <CenteredSpinner label="Loading events…" />
      ) : isError ? (
        <ErrorState message="Couldn't load events." onRetry={() => refetch()} />
      ) : data && data.events.length === 0 ? (
        <EmptyState
          icon={<CalendarDays size={40} />}
          title="No events yet."
          hint="Create your first event to track pop-ups and stalls."
        />
      ) : (
        <div className="space-y-6">
          {grouped.active.length > 0 && (
            <Section
              title="Active"
              events={grouped.active}
              onEdit={setDraft}
              onStatusAction={handleStatusAction}
            />
          )}
          {grouped.planned.length > 0 && (
            <Section
              title="Planned"
              events={grouped.planned}
              onEdit={setDraft}
              onStatusAction={handleStatusAction}
            />
          )}
          {grouped.closed.length > 0 && (
            <Section
              title="Closed"
              events={grouped.closed}
              onEdit={setDraft}
              onStatusAction={handleStatusAction}
            />
          )}
        </div>
      )}

      {(draft || creating) && (
        <EventEditor
          event={draft}
          onClose={() => {
            setDraft(null);
            setCreating(false);
          }}
          onSaved={() => {
            setDraft(null);
            setCreating(false);
            qc.invalidateQueries({ queryKey: ["events"] });
            qc.invalidateQueries({ queryKey: ["orders"] });
            qc.invalidateQueries({ queryKey: ["expenses"] });
            qc.invalidateQueries({ queryKey: ["dashboard"] });
          }}
        />
      )}
    </AppShell>
  );
}

function Section({
  title,
  events,
  onEdit,
  onStatusAction,
}: {
  title: string;
  events: EventItem[];
  onEdit: (event: EventItem) => void;
  onStatusAction: (event: EventItem, action: "start" | "close" | "reopen") => void;
}) {
  const [confirmingStatus, setConfirmingStatus] = useState<{ id: string; action: "close" } | null>(null);

  return (
    <section>
      <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink/40">
        {title}
      </h2>
      <div className="space-y-2">
        {events.map((event) => {
          const confirming = confirmingStatus?.id === event.id;
          const dateRange = event.endDate
            ? `${event.location} · ${format(new Date(event.startDate), "dd MMM")} to ${format(new Date(event.endDate), "dd MMM")}`
            : `${event.location} · from ${format(new Date(event.startDate), "dd MMM")}`;

          return (
            <div key={event.id} className="card p-4">
              <div className="mb-2 flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-semibold">{event.name}</h3>
                  <p className="text-xs text-ink/50">{dateRange}</p>
                </div>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase",
                    event.status === "active" && "bg-brand/10 text-brand",
                    event.status === "planned" && "bg-black/5 text-ink/50",
                    event.status === "closed" && "bg-black/10 text-ink/40"
                  )}
                >
                  {event.status}
                </span>
              </div>

              <div className="mb-3 flex items-center gap-4 text-xs text-ink/60">
                <span>
                  {event.orderCount} order{event.orderCount !== 1 ? "s" : ""} · {formatINR(event.revenue)}
                </span>
                <span>Expenses: {formatINR(event.expenses)}</span>
              </div>

              <div className="flex items-center gap-2">
                {event.status === "planned" && (
                  <button
                    onClick={() => onStatusAction(event, "start")}
                    className="btn-ghost flex-1 py-2 text-sm"
                  >
                    Start
                  </button>
                )}
                {event.status === "active" && (
                  <>
                    {!confirming ? (
                      <button
                        onClick={() => setConfirmingStatus({ id: event.id, action: "close" })}
                        className="btn-ghost flex-1 py-2 text-sm"
                      >
                        Close
                      </button>
                    ) : (
                      <>
                        <button
                          onClick={() => setConfirmingStatus(null)}
                          className="btn-ghost flex-1 py-2 text-xs"
                        >
                          Cancel
                        </button>
                        <button
                          onClick={() => {
                            onStatusAction(event, "close");
                            setConfirmingStatus(null);
                          }}
                          className="btn-ghost flex-1 bg-money-negative/10 py-2 text-xs font-semibold text-money-negative"
                        >
                          Close event
                        </button>
                      </>
                    )}
                  </>
                )}
                {event.status === "closed" && (
                  <button
                    onClick={() => onStatusAction(event, "reopen")}
                    className="btn-ghost flex-1 py-2 text-sm"
                  >
                    Reopen
                  </button>
                )}
                <Link
                  href={`/dashboard?eventId=${event.id}`}
                  className="btn-ghost flex-1 py-2 text-sm"
                >
                  Report
                </Link>
                {(event.status === "active" || event.status === "closed") && (
                  <Link
                    href={`/petty-cash?eventId=${event.id}`}
                    className="btn-ghost flex-1 py-2 text-sm"
                  >
                    Petty cash
                  </Link>
                )}
                <button
                  onClick={() => onEdit(event)}
                  className="text-ink/40 hover:text-brand"
                  aria-label="Edit event"
                >
                  <Pencil size={18} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function EventEditor({
  event,
  onClose,
  onSaved,
}: {
  event: EventItem | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();

  const [name, setName] = useState(event?.name ?? "");
  const [location, setLocation] = useState(event?.location ?? "");
  const [startDate, setStartDate] = useState(
    event?.startDate ?? todayLocal()
  );
  const [endDate, setEndDate] = useState(event?.endDate ?? "");
  const [notes, setNotes] = useState(event?.notes ?? "");
  const [startNow, setStartNow] = useState(!event);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const canDelete = event && event.orderCount === 0 && event.expenses === 0;

  async function save() {
    if (!name.trim()) {
      setErr("Event name is required.");
      return;
    }

    setSaving(true);
    setErr(null);

    type PayloadType = {
      name: string;
      location: string;
      startDate: string;
      endDate?: string | null;
      notes: string;
      startNow?: boolean;
    };

    const payload: PayloadType = {
      name: name.trim(),
      location: location.trim(),
      startDate,
      notes: notes.trim(),
    };

    if (event) {
      payload.endDate = endDate || null;
    } else {
      if (endDate) payload.endDate = endDate;
      payload.startNow = startNow;
    }

    try {
      if (event) {
        await apiSend(`/api/events/${event.id}`, "PATCH", payload);
        toast.success("Event updated");
      } else {
        await apiSend("/api/events", "POST", payload);
        toast.success("Event created");
      }
      onSaved();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't save.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteEvent() {
    if (!event) return;

    setDeleting(true);
    try {
      await apiSend(`/api/events/${event.id}`, "DELETE");
      toast.success("Event deleted");
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't delete.");
    } finally {
      setDeleting(false);
      setConfirmingDelete(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center">
      <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-t-2xl bg-white p-5 sm:rounded-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">
            {event ? "Edit event" : "New event"}
          </h2>
          <button onClick={onClose} aria-label="Close" className="text-ink/40">
            <X size={22} />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="label">Name</label>
            <input
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Sion Pop-up"
            />
          </div>

          <div>
            <label className="label">Location</label>
            <input
              className="input"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g. Sion Circle"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Start date</label>
              <input
                type="date"
                className="input"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div>
              <label className="label">End date (optional)</label>
              <input
                type="date"
                className="input"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label className="label">Notes (optional)</label>
            <textarea
              className="input min-h-[80px] resize-y"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Timing, contact, special details..."
            />
          </div>

          {!event && (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-5 w-5 accent-brand"
                checked={startNow}
                onChange={(e) => setStartNow(e.target.checked)}
              />
              Start this event now
            </label>
          )}

          {err && (
            <p className="text-sm font-medium text-money-negative">{err}</p>
          )}

          <div className="flex gap-2 pt-1">
            <button onClick={onClose} className="btn-ghost flex-1 py-3">
              Cancel
            </button>
            <button
              onClick={save}
              className="btn-primary flex-1 py-3"
              disabled={saving}
            >
              {saving ? <Spinner className="text-white" /> : "Save"}
            </button>
          </div>

          {event && canDelete && (
            <div className="mt-4 border-t border-black/10 pt-4">
              {!confirmingDelete ? (
                <button
                  onClick={() => setConfirmingDelete(true)}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-money-negative/30 py-2 text-sm font-medium text-money-negative hover:bg-money-negative/5"
                >
                  <Trash2 size={16} /> Delete event
                </button>
              ) : (
                <div className="space-y-2">
                  <p className="text-sm text-ink/60">
                    Delete &quot;{event.name}&quot; permanently?
                  </p>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setConfirmingDelete(false)}
                      className="btn-ghost flex-1 py-2 text-sm"
                      disabled={deleting}
                    >
                      Keep
                    </button>
                    <button
                      onClick={deleteEvent}
                      className="flex-1 rounded-lg bg-money-negative py-2 text-sm font-semibold text-white"
                      disabled={deleting}
                    >
                      {deleting ? <Spinner className="text-white" /> : "Delete"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
