"use client";

import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { ArrowLeft, Phone, Trash2, Utensils, X } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { OrderComposer, type ComposerSubmit } from "@/components/OrderComposer";
import { useToast } from "@/components/ToastProvider";
import { CenteredSpinner, ErrorState, Spinner } from "@/components/ui";
import { apiGet, apiSend } from "@/lib/fetcher";
import { formatINR, cn } from "@/lib/utils";
import { useState } from "react";

type OrderItem = {
  id: string;
  itemName: string;
  unitPrice: number;
  quantity: number;
};
type Order = {
  id: string;
  total: number;
  orderType: "dine_in" | "phone";
  tableNo: number | null;
  customerName: string | null;
  customerPhone: string | null;
  createdAt: string;
  createdBy: string;
  items: OrderItem[];
};

export default function OrderDetailPage({
  params,
}: {
  params: { id: string };
}) {
  const router = useRouter();
  const qc = useQueryClient();
  const id = params.id;

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["order", id],
    queryFn: () => apiGet<{ order: Order }>(`/api/orders/${id}`),
  });

  const settingsQuery = useQuery({
    queryKey: ["settings"],
    queryFn: () => apiGet<{ tableCount: number }>("/api/settings"),
  });
  const tableCount = settingsQuery.data?.tableCount ?? 0;

  const order = data?.order;
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmingItemId, setConfirmingItemId] = useState<string | null>(null);
  const [removingItemId, setRemovingItemId] = useState<string | null>(null);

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
      // Drop this order from any cached lists, then leave the detail screen.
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
    } catch (e) {
      // Show a friendly message instead of an unhandled rejection, and
      // resync from the server (e.g. if the order was deleted elsewhere).
      setActionError(
        e instanceof Error ? e.message : "Couldn't update the order."
      );
      qc.invalidateQueries({ queryKey: ["order", id] });
    } finally {
      setSaving(false);
    }
  }

  function setType(orderType: Order["orderType"]) {
    if (!order || order.orderType === orderType) return;
    return patchOrder({ orderType });
  }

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
          {/* Current order */}
          <div className="card mb-3 p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1 rounded-lg bg-black/5 p-0.5">
                <TypeOption
                  active={order.orderType === "dine_in"}
                  disabled={saving}
                  onClick={() => setType("dine_in")}
                  icon={<Utensils size={13} />}
                  label="Dine-in"
                />
                <TypeOption
                  active={order.orderType === "phone"}
                  disabled={saving}
                  onClick={() => setType("phone")}
                  icon={<Phone size={13} />}
                  label="Phone"
                />
                {saving && <Spinner className="mx-1 h-4 w-4 text-ink/40" />}
              </div>
              <span className="text-xs text-ink/40">
                {format(new Date(order.createdAt), "h:mm a")}
              </span>
            </div>

            {/* Table (dine-in) or customer (phone) */}
            {order.orderType === "dine_in" ? (
              <TableEditor
                tableCount={tableCount}
                tableNo={order.tableNo}
                disabled={saving}
                onPick={(n) => patchOrder({ tableNo: n })}
              />
            ) : (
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
            )}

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
                    {it.itemName}
                  </span>
                  <span className="nums shrink-0 text-ink/50">
                    {formatINR(it.unitPrice * it.quantity)}
                  </span>
                  {/* Remove a single item (e.g. a cancelled dish). Hidden on the
                      last item — deleting the whole order is the action there. */}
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

            {/* Delete / cancel this order — two-step confirm to avoid slips. */}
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

          {/* Reuse the tap-to-order grid; appends to this order. */}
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

function TableEditor({
  tableCount,
  tableNo,
  disabled,
  onPick,
}: {
  tableCount: number;
  tableNo: number | null;
  disabled: boolean;
  onPick: (n: number | null) => void;
}) {
  if (tableCount <= 0) {
    return (
      <p className="text-xs text-ink/40">
        Set your number of tables in More → Tables to assign one.
      </p>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 text-xs text-ink/40">Table</span>
      {Array.from({ length: tableCount }, (_, i) => i + 1).map((n) => (
        <button
          key={n}
          disabled={disabled}
          onClick={() => onPick(tableNo === n ? null : n)}
          className={cn(
            "nums h-9 min-w-9 rounded-lg px-2 text-sm font-semibold transition disabled:opacity-50",
            tableNo === n ? "bg-brand text-white" : "bg-black/5 text-ink/60"
          )}
        >
          {n}
        </button>
      ))}
    </div>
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
      {dirty && (
        <button
          onClick={() => onSave(n, p)}
          disabled={saving}
          className="btn-ghost w-full py-1.5 text-xs"
        >
          {saving ? <Spinner className="h-4 w-4" /> : "Save customer details"}
        </button>
      )}
    </div>
  );
}
