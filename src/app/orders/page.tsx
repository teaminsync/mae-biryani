"use client";

import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  ReceiptText,
  Phone,
  Store,
  ChevronRight,
  Plus,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { CenteredSpinner, EmptyState, ErrorState } from "@/components/ui";
import { apiGet } from "@/lib/fetcher";
import { formatINR } from "@/lib/utils";
import { PAYMENT_LABELS } from "@/lib/payment-types";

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
  items: OrderItem[];
};

type OrdersData = {
  orders: Order[];
  total: number;
  payments: { cash: number; upi: number; unrecorded: number };
  scope:
    | { type: "today" }
    | { type: "event"; event: { id: string; name: string; status: string } };
};

export default function OrdersPage() {
  const router = useRouter();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["orders", "today"],
    queryFn: () => apiGet<OrdersData>("/api/orders"),
    refetchInterval: 30_000,
  });

  const scopeLabel =
    data?.scope.type === "event"
      ? `Event: ${data.scope.event.name}`
      : "Today - orders without an event";

  const emptyHint =
    data?.scope.type === "event"
      ? `No orders for this event yet.`
      : "No orders yet today.";

  return (
    <AppShell
      title="Orders"
      right={
        data ? (
          <div className="text-right">
            <p className="text-[11px] uppercase text-ink/40">Total</p>
            <p className="nums text-lg font-bold text-money-positive">
              {formatINR(data.total)}
            </p>
          </div>
        ) : undefined
      }
    >
      {data && (
        <>
          <p className="mb-1 text-xs text-ink/40">{scopeLabel}</p>
          <p className="mb-3 text-xs text-ink/60">
            Cash {formatINR(data.payments.cash)} - UPI {formatINR(data.payments.upi)}
            {data.payments.unrecorded > 0 && ` - Not recorded ${formatINR(data.payments.unrecorded)}`}
          </p>
        </>
      )}
      {isLoading ? (
        <CenteredSpinner label="Loading orders…" />
      ) : isError ? (
        <ErrorState message="Couldn't load orders." onRetry={() => refetch()} />
      ) : !data || data.orders.length === 0 ? (
        <EmptyState
          icon={<ReceiptText size={40} />}
          title={emptyHint}
          hint="Saved orders will appear here with a running total."
        />
      ) : (
        <div className="space-y-3">
          {data.orders.map((order, idx) => {
            const orderDate = new Date(order.createdAt);
            const isToday =
              orderDate.toDateString() === new Date().toDateString();
            const timeLabel = isToday
              ? format(orderDate, "h:mm a")
              : format(orderDate, "d MMM, h:mm a");

            return (
              <button
                key={order.id}
                onClick={() => router.push(`/orders/${order.id}`)}
                className="card block w-full p-4 text-left transition active:scale-[0.99] hover:bg-black/[0.01]"
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand/10 text-xs font-bold text-brand">
                      {data.orders.length - idx}
                    </span>
                    {order.orderType === "pre_order" ? (
                      <span className="flex items-center gap-1 rounded-full bg-black/5 px-2 py-0.5 text-xs font-semibold text-ink/60">
                        <Phone size={12} />
                        {order.customerName || "Pre-order"}
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-xs font-medium text-ink/50">
                        <Store size={13} /> Walk-in
                      </span>
                    )}
                    {order.paymentMethod && (
                      <span className="rounded-full bg-brand/10 px-2 py-0.5 text-xs font-medium text-brand">
                        {PAYMENT_LABELS[order.paymentMethod as "cash" | "upi"]}
                      </span>
                    )}
                    <span className="text-xs text-ink/40">{timeLabel}</span>
                  </div>
                  <span className="nums shrink-0 text-lg font-bold">
                    {formatINR(order.total)}
                  </span>
                </div>
                <ul className="space-y-1">
                  {order.items.map((it) => (
                    <li
                      key={it.id}
                      className="flex justify-between text-sm text-ink/70"
                    >
                      <span>
                        <span className="nums font-medium text-ink">
                          {it.quantity}×
                        </span>{" "}
                        {it.itemName}{" "}
                        <span className="text-ink/40">({it.sizeLabel})</span>
                      </span>
                      <span className="nums text-ink/50">
                        {formatINR(it.unitPrice * it.quantity)}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="mt-2 flex items-center justify-between border-t border-black/5 pt-2 text-xs font-medium text-brand">
                  <span className="flex items-center gap-1">
                    <Plus size={14} /> Add items / edit
                  </span>
                  <ChevronRight size={16} className="text-ink/30" />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
