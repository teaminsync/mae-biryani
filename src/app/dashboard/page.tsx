"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import { TrendingUp, ReceiptText, Wallet } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { CenteredSpinner, ErrorState, EmptyState } from "@/components/ui";
import { apiGet } from "@/lib/fetcher";
import { formatINR, cn } from "@/lib/utils";
import { BRAND } from "@/lib/brand";
import { EXPENSE_LABELS, type ExpenseTypeValue } from "@/lib/expense-types";

type Dashboard = {
  scope:
    | { type: "all" }
    | {
        type: "event";
        event: {
          id: string;
          name: string;
          location: string;
          status: string;
          startDate: string;
          endDate: string | null;
        };
      };
  totals: { revenue: number; orderCount: number; expenses: number; net: number };
  expenseBreakdown: { type: string; amount: number }[];
  payments: { cash: number; upi: number; unrecorded: number };
  pettyCash: { total: number; count: number; cashInHand: number | null };
  freebies: { count: number; value: number };
  topDishes: { name: string; quantity: number; revenue: number }[];
  revenueSeries: { date: string; label: string; revenue: number }[];
  events: { id: string; name: string; status: string }[];
};

export default function DashboardPage() {
  return (
    <Suspense fallback={<CenteredSpinner label="Loading…" />}>
      <DashboardContent />
    </Suspense>
  );
}

function DashboardContent() {
  const params = useSearchParams();
  const eventIdParam = params.get("eventId");

  const { data: activeEventData } = useQuery({
    queryKey: ["events", "active"],
    queryFn: () => apiGet<{ event: { id: string } | null }>("/api/events/active"),
  });

  const [choice, setChoice] = useState<string | undefined>(eventIdParam ?? undefined);
  const activeId = activeEventData?.event?.id ?? null;
  const effective = choice ?? activeId ?? "all";

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["dashboard", effective],
    queryFn: () => {
      const url = effective !== "all" ? `/api/dashboard?eventId=${effective}` : "/api/dashboard";
      return apiGet<Dashboard>(url);
    },
  });

  const forbidden = error instanceof Error && /owner/i.test(error.message);

  return (
    <AppShell title="Dashboard">
      {isLoading ? (
        <CenteredSpinner label="Crunching numbers…" />
      ) : forbidden ? (
        <EmptyState
          title="Owner access only"
          hint="Finance and analytics are visible to the owner account."
        />
      ) : isError ? (
        <ErrorState
          message="Couldn't load the dashboard."
          onRetry={() => refetch()}
        />
      ) : data ? (
        <div className="space-y-4">
          {/* Scope selector */}
          <div>
            <label className="label text-xs">Scope</label>
            <select
              className="input"
              value={effective}
              onChange={(e) => setChoice(e.target.value)}
            >
              <option value="all">All time</option>
              {data.events.map((event) => (
                <option key={event.id} value={event.id}>
                  {event.name} ({event.status})
                </option>
              ))}
            </select>
          </div>

          {/* Stat cards */}
          <div className="grid grid-cols-2 gap-3">
            <StatCard
              icon={<TrendingUp size={18} />}
              label="Revenue"
              value={formatINR(data.totals.revenue)}
              accent="positive"
            />
            <StatCard
              icon={<ReceiptText size={18} />}
              label="Orders"
              value={String(data.totals.orderCount)}
            />
            <StatCard
              icon={<Wallet size={18} />}
              label="Expenses + petty cash"
              value={formatINR(data.totals.expenses + data.pettyCash.total)}
              accent="negative"
            />
            <StatCard
              icon={<TrendingUp size={18} />}
              label="Net"
              value={formatINR(data.totals.net)}
              accent={data.totals.net >= 0 ? "positive" : "negative"}
            />
          </div>

          {/* Payments card */}
          <div className="card p-4">
            <h2 className="mb-3 text-sm font-semibold text-ink/60">Payments</h2>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm text-ink/60">Cash</span>
                <span className="nums text-sm font-semibold text-ink">{formatINR(data.payments.cash)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-ink/60">UPI</span>
                <span className="nums text-sm font-semibold text-ink">{formatINR(data.payments.upi)}</span>
              </div>
              {data.payments.unrecorded > 0 && (
                <div className="flex items-center justify-between">
                  <span className="text-sm text-ink/60">Not recorded</span>
                  <span className="nums text-sm font-semibold text-ink">{formatINR(data.payments.unrecorded)}</span>
                </div>
              )}
            </div>
          </div>

          {/* Cash position card */}
          <div className="card p-4">
            <h2 className="mb-3 text-sm font-semibold text-ink/60">
              Cash position
            </h2>
            {data.scope.type === "event" ? (
              <>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-ink/60">Cash sales</span>
                    <span className="nums text-sm font-semibold text-ink">{formatINR(data.payments.cash)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-ink/60">Petty cash given out</span>
                    <span className="nums text-sm font-semibold text-money-negative">− {formatINR(data.pettyCash.total)}</span>
                  </div>
                  <div className="flex items-center justify-between border-t border-black/10 pt-2">
                    <span className="text-sm font-bold text-ink">Cash in hand</span>
                    <span className={cn(
                      "nums text-lg font-extrabold",
                      (data.pettyCash.cashInHand ?? 0) < 0 ? "text-money-negative" : "text-ink"
                    )}>
                      {formatINR(data.pettyCash.cashInHand ?? 0)}
                    </span>
                  </div>
                </div>
                <p className="mt-2 text-xs text-ink/40">
                  UPI sales are not counted as cash.
                </p>
                <Link
                  href={`/petty-cash?eventId=${data.scope.event.id}`}
                  className="btn-ghost mt-2 w-full py-2 text-sm"
                >
                  Petty cash
                </Link>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-ink/60">Petty cash given out</span>
                  <span className="nums text-sm font-semibold text-ink">{formatINR(data.pettyCash.total)}</span>
                </div>
                <p className="mt-1 text-xs text-ink/40">
                  {data.pettyCash.count} {data.pettyCash.count === 1 ? "entry" : "entries"}
                </p>
                <p className="mt-2 text-xs text-ink/40">
                  Pick an event to see its cash in hand.
                </p>
              </>
            )}
          </div>

          {/* Freebies card */}
          <div className="card p-4">
            <h2 className="mb-3 text-sm font-semibold text-ink/60">Freebies</h2>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm text-ink/60">Items given away</span>
                <span className="nums text-sm font-semibold text-ink">{data.freebies.count}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-ink/60">Value at menu price</span>
                <span className="nums text-sm font-semibold text-ink">{formatINR(data.freebies.value)}</span>
              </div>
            </div>
            <p className="mt-2 text-xs text-ink/40">
              Not counted in sales or net.
            </p>
            {data.scope.type === "event" && (
              <Link
                href={`/freebies?eventId=${data.scope.event.id}`}
                className="btn-ghost mt-2 w-full py-2 text-sm"
              >
                Freebies
              </Link>
            )}
          </div>

          {/* Revenue chart */}
          <div className="card p-4">
            <h2 className="mb-3 text-sm font-semibold text-ink/60">
              Revenue{" "}
              {data.scope.type === "all"
                ? "— last 14 days"
                : `— ${data.scope.event.name}`}
            </h2>
            {data.revenueSeries.length === 0 || data.revenueSeries.every((d) => d.revenue === 0) ? (
              <p className="py-10 text-center text-sm text-ink/40">
                No revenue recorded yet.
              </p>
            ) : (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={data.revenueSeries}
                    margin={{ top: 4, right: 4, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke="#eee"
                    />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 10, fill: "#999" }}
                      interval="preserveStartEnd"
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 10, fill: "#999" }}
                      tickLine={false}
                      axisLine={false}
                      width={44}
                      tickFormatter={(v) => `₹${v}`}
                    />
                    <Tooltip
                      formatter={(v: number) => [formatINR(v), "Revenue"]}
                      cursor={{ fill: "rgba(0,0,0,0.06)" }}
                    />
                    <Bar
                      dataKey="revenue"
                      fill={BRAND.colors.primary}
                      radius={[4, 4, 0, 0]}
                      maxBarSize={28}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Top dishes */}
          {data.topDishes.length > 0 && (
            <div className="card p-4">
              <h2 className="mb-3 text-sm font-semibold text-ink/60">
                Top dishes
              </h2>
              <div className="space-y-2">
                {data.topDishes.map((dish, idx) => (
                  <div key={dish.name} className="flex items-center justify-between gap-3">
                    <span className="text-sm text-ink/70">
                      <span className="font-semibold text-ink">{idx + 1}.</span> {dish.name}
                    </span>
                    <div className="flex items-center gap-3 text-xs">
                      <span className="text-ink/50">{dish.quantity}×</span>
                      <span className="nums font-semibold text-ink">
                        {formatINR(dish.revenue)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Finance breakdown */}
          <div className="card p-4">
            <h2 className="mb-3 text-sm font-semibold text-ink/60">
              Finance{" "}
              {data.scope.type === "event"
                ? `— ${data.scope.event.name}`
                : "— all time"}
            </h2>
            <FinanceRow
              label="Revenue"
              value={formatINR(data.totals.revenue)}
              accent="positive"
            />
            {data.expenseBreakdown.map((e) => (
              <FinanceRow
                key={e.type}
                label={EXPENSE_LABELS[e.type as ExpenseTypeValue] ?? e.type}
                value={`− ${formatINR(e.amount)}`}
                accent="negative"
                indent
              />
            ))}
            <FinanceRow
              label="Total expenses"
              value={`− ${formatINR(data.totals.expenses)}`}
              accent="negative"
            />
            <FinanceRow
              label="Petty cash"
              value={`− ${formatINR(data.pettyCash.total)}`}
              accent="negative"
            />
            <div className="mt-2 border-t border-black/10 pt-2">
              <FinanceRow
                label="Net"
                value={formatINR(data.totals.net)}
                accent={data.totals.net >= 0 ? "positive" : "negative"}
                bold
              />
            </div>
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}

function StatCard({
  icon,
  label,
  value,
  accent,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  accent?: "positive" | "negative";
}) {
  return (
    <div className="card p-4">
      <div className="mb-1 flex items-center gap-1.5 text-ink/40">
        {icon}
        <span className="text-xs font-medium">{label}</span>
      </div>
      <p
        className={cn(
          "nums text-2xl font-extrabold",
          accent === "positive" && "text-money-positive",
          accent === "negative" && "text-money-negative"
        )}
      >
        {value}
      </p>
    </div>
  );
}

function FinanceRow({
  label,
  value,
  accent,
  bold,
  indent,
}: {
  label: string;
  value: string;
  accent?: "positive" | "negative";
  bold?: boolean;
  indent?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-center justify-between py-1.5",
        indent && "pl-3"
      )}
    >
      <span
        className={cn(
          "text-sm",
          bold ? "font-bold text-ink" : "text-ink/60",
          indent && "text-ink/45"
        )}
      >
        {label}
      </span>
      <span
        className={cn(
          "nums text-sm",
          bold ? "text-lg font-extrabold" : "font-semibold",
          accent === "positive" && "text-money-positive",
          accent === "negative" && "text-money-negative"
        )}
      >
        {value}
      </span>
    </div>
  );
}
