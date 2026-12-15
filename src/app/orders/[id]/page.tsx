"use client";

import { useRouter, useParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { ArrowLeft, Phone, Trash2, Store, X, CalendarDays } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { OrderComposer, type ComposerSubmit } from "@/components/OrderComposer";
import { useToast } from "@/components/ToastProvider";
import { CenteredSpinner, ErrorState, Spinner } from "@/components/ui";
import { apiGet, apiSend } from "@/lib/fetcher";
import { formatINR, cn } from "@/lib/utils";
import { PHONE_REGEX } from "@/lib/validators";
import { PAYMENT_LABELS } from "@/lib/payment-types";
import { useState } from "react";
import { useSession } from "next-auth/react";
import type { EventItem } from "@/lib/types";

type OrderItem = {
  id: string;
  itemName: string;
  sizeLabel: string;
  unitPrice: number;
  quantity: number;
};
type Order = {
  id: string;
  total: number;
  orderType: "walk_in" | "pre_order";
  customerName: string | null;
  customerPhone: string | null;
  paymentMethod: string | null;
  createdAt: string;
  createdBy: string;
  event?: { id: string; name: string } | null;
  items: OrderItem[];
};

export default function OrderDetailPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const { id } = useParams<{ id: string }>();
  const { data: session } = useSession();
  const isOwner = session?.user?.role === "owner";

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["order", id],
    queryFn: () => apiGet<{ order: Order }>(`/api/orders/${id}`),
  });

  const { data: eventsData } = useQuery({
    queryKey: ["events"],
    queryFn: () => apiGet<{ events: EventItem[] }>("/api/events"),
    enabled: isOwner,
  });

  const order = data?.order;
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmingItemId, setConfirmingItemId] = useState<string | null>(null);
  const [removingItemId, setRemovingItemId] = useState<string | null>(null);

  // Pre-order editor local state
  const [editingPreOrder, setEditingPreOrder] = useState(false);
  const [pendingName, setPendingName] = useState("");
  const [pendingPhone, setPendingPhone] = useState("");

  async function removeItem(itemId: string) {
    setRemovingItemId(itemId);
    try {
      await apiSend(`/api/orders/${id}/items/${itemId}`, "DELETE");
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["order", id] }),
        qc.invalidateQueries({ queryKey: ["orders", "today"] }),
      ]);
      toast.success("Item removed");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't remove the item.");
    } finally {
      setRemovingItemId(null);
      setConfirmingItemId(null);
    }
  }

  async function deleteOrder() {
    setDeleting(true);
    try {
      await apiSend(`/api/orders/${id}`, "DELETE");
      qc.removeQueries({ queryKey: ["order", id] });
      await qc.invalidateQueries({ queryKey: ["orders", "today"] });
      toast.success("Order deleted");
      router.push("/orders");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't delete the order.");
      setDeleting(false);
      setConfirmingDelete(false);
    }
  }

  async function patchOrder(fields: Record<string, unknown>) {
    setSaving(true);
    setActionError(null);
    try {
      await apiSend(`/api/orders/${id}`, "PATCH", fields);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["order", id] }),
        qc.invalidateQueries({ queryKey: ["orders", "today"] }),
      ]);
      toast.success("Order updated");
      setEditingPreOrder(false);
    } catch (e) {
      setActionError(
        e instanceof Error ? e.message : "Couldn't update the order."
      );
      qc.invalidateQueries({ queryKey: ["order", id] });
    } finally {
      setSaving(false);
    }
  }

  function cancelPreOrderEdit() {
    setEditingPreOrder(false);
    setPendingName("");
    setPendingPhone("");
  }

  function handleTypeClick(newType: Order["orderType"]) {
    if (!order || saving) return;

    if (newType === "walk_in") {
      if (editingPreOrder) {
        cancelPreOrderEdit();
        return;
      }
      if (order.orderType === "walk_in") return;
      patchOrder({ orderType: "walk_in" });
      return;
    }

    // newType === "pre_order"
    if (order.orderType === "pre_order" || editingPreOrder) return;
    setEditingPreOrder(true);
    setPendingName(order.customerName ?? "");
    setPendingPhone(order.customerPhone ?? "");
  }

  function handleSavePreOrder() {
    patchOrder({
      orderType: "pre_order",
      customerName: pendingName.trim() || null,
      customerPhone: pendingPhone.trim() || null,
    });
  }

  const preOrderValid =
    pendingName.trim() !== "" &&
    pendingPhone.trim() !== "" &&
    PHONE_REGEX.test(pendingPhone.trim());

  async function appendItems(payload: ComposerSubmit) {
    await apiSend(`/api/orders/${id}/items`, "POST", { items: payload.items });
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["order", id] }),
      qc.invalidateQueries({ queryKey: ["orders", "today"] }),
    ]);
    toast.success("Items added");
  }

  return (
    <AppShell
      title="Order"
      footerSpace
      right={
        <button
          onClick={() => router.push("/orders")}
          className="flex items-center gap-1 text-sm text-ink/50 hover:text-ink"
          aria-label="Back to orders"
        >
          <ArrowLeft size={16} /> Orders
        </button>
      }
    >
      {isLoading ? (
        <CenteredSpinner label="Loading order…" />
      ) : isError || !order ? (
        <ErrorState message="Couldn't load this order." onRetry={() => refetch()} />
      ) : (
        <>
          <div className="card mb-3 p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1 rounded-lg bg-black/5 p-0.5">
                <TypeOption
                  active={order.orderType === "walk_in" && !editingPreOrder}
                  disabled={saving}
                  onClick={() => handleTypeClick("walk_in")}
                  icon={<Store size={13} />}
                  label="Walk-in"
                />
                <TypeOption
                  active={order.orderType === "pre_order" || editingPreOrder}
                  disabled={saving}
                  onClick={() => handleTypeClick("pre_order")}
                  icon={<Phone size={13} />}
                  label="Pre-order"
                />
                {saving && <Spinner className="mx-1 h-4 w-4 text-ink/40" />}
              </div>
              <span className="text-xs text-ink/40">
                {format(new Date(order.createdAt), "h:mm a")}
              </span>
            </div>

            {editingPreOrder ? (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    className="input !py-2 text-sm"
                    value={pendingName}
                    onChange={(e) => setPendingName(e.target.value)}
                    placeholder="Customer name"
                    aria-label="Customer name"
                  />
                  <input
                    className="input nums !py-2 text-sm"
                    value={pendingPhone}
                    onChange={(e) => setPendingPhone(e.target.value)}
                    placeholder="Phone number"
                    inputMode="tel"
                    aria-label="Customer phone number"
                  />
                </div>
                {!preOrderValid && (
                  <p className="text-xs text-ink/40">
                    Enter name and phone for a pre-order.
                  </p>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={cancelPreOrderEdit}
                    disabled={saving}
                    className="btn-ghost flex-1 py-1.5 text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSavePreOrder}
                    disabled={saving || !preOrderValid}
                    className="btn-ghost flex-1 py-1.5 text-xs"
                  >
                    {saving ? <Spinner className="h-4 w-4" /> : "Save"}
                  </button>
                </div>
              </div>
            ) : order.orderType === "pre_order" ? (
              <CustomerEditor
                key={order.id}
                name={order.customerName ?? ""}
                phone={order.customerPhone ?? ""}
                saving={saving}
                onSave={(name, phone) =>
                  patchOrder({
                    customerName: name.trim() || null,
                    customerPhone: phone.trim() || null,
                  })
                }
              />
            ) : null}

            {/* Event chip (all users) and selector (owner only) */}
            {order.event && !isOwner && (
              <div className="mt-3 flex items-center gap-2 text-xs text-ink/60">
                <CalendarDays size={14} />
                <span>{order.event.name}</span>
              </div>
            )}

            {isOwner && eventsData && (
              <div className="mt-3">
                <label className="label text-xs">Event</label>
                <select
                  className="input !py-2 text-sm"
                  value={order.event?.id ?? "none"}
                  onChange={async (e) => {
                    const eventId = e.target.value === "none" ? null : e.target.value;
                    try {
                      await apiSend(`/api/orders/${id}`, "PATCH", { eventId });
                      await Promise.all([
                        qc.invalidateQueries({ queryKey: ["order", id] }),
                        qc.invalidateQueries({ queryKey: ["orders"] }),
                        qc.invalidateQueries({ queryKey: ["events"] }),
                      ]);
                      toast.success("Order moved");
                    } catch (e) {
                      toast.error(e instanceof Error ? e.message : "Couldn't move the order.");
                    }
                  }}
                >
                  <option value="none">No event</option>
                  {eventsData.events.map((event) => (
                    <option key={event.id} value={event.id}>
                      {event.name} ({event.status})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Payment method selector */}
            <div className="mt-3">
              <p className="label text-xs mb-1">Payment</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={async () => {
                    if (order.paymentMethod === "cash") return;
                    try {
                      await apiSend(`/api/orders/${id}`, "PATCH", { paymentMethod: "cash" });
                      await Promise.all([
                        qc.invalidateQueries({ queryKey: ["order", id] }),
                        qc.invalidateQueries({ queryKey: ["orders"] }),
                        qc.invalidateQueries({ queryKey: ["dashboard"] }),
                        qc.invalidateQueries({ queryKey: ["petty-cash"] }),
                      ]);
                      toast.success("Payment updated");
                    } catch (e) {
                      toast.error(e instanceof Error ? e.message : "Couldn't update payment.");
                    }
                  }}
                  className={cn(
                    "rounded-lg px-4 py-3 text-sm font-medium transition",
                    order.paymentMethod === "cash"
                      ? "bg-brand text-white"
                      : "border border-black/10 bg-white text-ink hover:border-brand/40"
                  )}
                >
                  {PAYMENT_LABELS.cash}
                </button>
                <button
                  onClick={async () => {
                    if (order.paymentMethod === "upi") return;
                    try {
                      await apiSend(`/api/orders/${id}`, "PATCH", { paymentMethod: "upi" });
                      await Promise.all([
                        qc.invalidateQueries({ queryKey: ["order", id] }),
                        qc.invalidateQueries({ queryKey: ["orders"] }),
                        qc.invalidateQueries({ queryKey: ["dashboard"] }),
                        qc.invalidateQueries({ queryKey: ["petty-cash"] }),
                      ]);
                      toast.success("Payment updated");
                    } catch (e) {
                      toast.error(e instanceof Error ? e.message : "Couldn't update payment.");
                    }
                  }}
                  className={cn(
                    "rounded-lg px-4 py-3 text-sm font-medium transition",
                    order.paymentMethod === "upi"
                      ? "bg-brand text-white"
                      : "border border-black/10 bg-white text-ink hover:border-brand/40"
                  )}
                >
                  {PAYMENT_LABELS.upi}
                </button>
              </div>
              {order.paymentMethod === null && (
                <p className="mt-1 text-xs text-ink/40">Not recorded</p>
              )}
            </div>

            {actionError && (
              <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-money-negative/20 bg-money-negative/5 px-3 py-2">
                <p className="text-xs font-medium text-money-negative">
                  {actionError}
                </p>
                <button
                  onClick={() => refetch()}
                  className="rounded-lg bg-money-negative px-3 py-1 text-xs font-semibold text-white"
                >
                  Refresh
                </button>
              </div>
            )}

            <ul className="mt-3 space-y-1.5">
              {order.items.map((it) => (
                <li
                  key={it.id}
                  className="flex items-center justify-between gap-2 text-sm text-ink/70"
                >
                  <span className="min-w-0 flex-1 truncate">
                    <span className="nums font-medium text-ink">
                      {it.quantity}×
                    </span>{" "}
                    {it.itemName}{" "}
                    <span className="text-ink/40">({it.sizeLabel})</span>
                  </span>
                  <span className="nums shrink-0 text-ink/50">
                    {formatINR(it.unitPrice * it.quantity)}
                  </span>
                  {order.items.length > 1 &&
                    (confirmingItemId === it.id ? (
                      <span className="flex shrink-0 items-center gap-1">
                        <button
                          onClick={() => setConfirmingItemId(null)}
                          disabled={removingItemId === it.id}
                          className="rounded-md px-2 py-1 text-xs font-medium text-ink/60"
                        >
                          Keep
                        </button>
                        <button
                          onClick={() => removeItem(it.id)}
                          disabled={removingItemId === it.id}
                          className="rounded-md bg-money-negative px-2 py-1 text-xs font-semibold text-white"
                        >
                          {removingItemId === it.id ? "…" : "Remove"}
                        </button>
                      </span>
                    ) : (
                      <button
                        onClick={() => setConfirmingItemId(it.id)}
                        aria-label={`Remove ${it.itemName}`}
                        className="shrink-0 p-1 text-ink/30 hover:text-money-negative"
                      >
                        <X size={16} />
                      </button>
                    ))}
                </li>
              ))}
            </ul>

            <div className="mt-3 flex items-center justify-between border-t border-black/10 pt-3">
              <span className="text-sm font-semibold text-ink/60">
                Order total
              </span>
              <span className="nums text-xl font-extrabold">
                {formatINR(order.total)}
              </span>
            </div>

            {confirmingDelete ? (
              <div className="mt-2 flex items-center gap-2 rounded-xl border border-money-negative/20 bg-money-negative/5 px-3 py-2">
                <span className="flex-1 text-xs font-medium text-money-negative">
                  Delete this order permanently?
                </span>
                <button
                  onClick={() => setConfirmingDelete(false)}
                  disabled={deleting}
                  className="btn-ghost px-3 py-1.5 text-xs"
                >
                  Keep
                </button>
                <button
                  onClick={deleteOrder}
                  disabled={deleting}
                  className="rounded-lg bg-money-negative px-3 py-1.5 text-xs font-semibold text-white"
                >
                  {deleting ? <Spinner className="h-4 w-4 text-white" /> : "Delete"}
                </button>
              </div>
            ) : (
              <button
                onClick={() => setConfirmingDelete(true)}
                className="mt-2 flex w-full items-center justify-center gap-1.5 py-2 text-sm font-medium text-money-negative hover:bg-money-negative/5 rounded-xl"
              >
                <Trash2 size={16} /> Delete order
              </button>
            )}
          </div>

          <p className="mb-2 px-1 text-sm font-semibold text-ink/60">
            Add follow-up items
          </p>

          <OrderComposer
            submitLabel="Add to order"
            onSubmit={appendItems}
            emptyHint="Tap items to add to this order"
          />
        </>
      )}
    </AppShell>
  );
}

function TypeOption({
  active,
  disabled,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  disabled: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition",
        active ? "bg-white text-ink shadow-sm" : "text-ink/50"
      )}
    >
      {icon}
      {label}
    </button>
  );
}

function CustomerEditor({
  name,
  phone,
  saving,
  onSave,
}: {
  name: string;
  phone: string;
  saving: boolean;
  onSave: (name: string, phone: string) => void;
}) {
  const [n, setN] = useState(name);
  const [p, setP] = useState(phone);
  const dirty = n !== name || p !== phone;

  const valid = n.trim() !== "" && p.trim() !== "" && PHONE_REGEX.test(p.trim());

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <input
          className="input !py-2 text-sm"
          value={n}
          onChange={(e) => setN(e.target.value)}
          placeholder="Customer name"
          aria-label="Customer name"
        />
        <input
          className="input nums !py-2 text-sm"
          value={p}
          onChange={(e) => setP(e.target.value)}
          placeholder="Phone number"
          inputMode="tel"
          aria-label="Customer phone number"
        />
      </div>
      {dirty && !valid && (
        <p className="text-xs text-ink/40">
          Enter name and phone for a pre-order.
        </p>
      )}
      {dirty && (
        <button
          onClick={() => onSave(n, p)}
          disabled={saving || !valid}
          className="btn-ghost w-full py-1.5 text-xs"
        >
          {saving ? <Spinner className="h-4 w-4" /> : "Save customer details"}
        </button>
      )}
    </div>
  );
}
