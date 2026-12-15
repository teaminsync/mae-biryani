import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireOwner } from "@/lib/api-auth";
import { toNum, isUuid } from "@/lib/utils";
import { subDays, startOfDay, endOfDay, format } from "date-fns";
import { toErrorResponse } from "@/lib/api-errors";
import { listEvents } from "@/lib/events";
import { getPaymentSplit, getEventCashSummary } from "@/lib/petty-cash";
import { getFreebieSummary } from "@/lib/freebies";

export const dynamic = "force-dynamic";

// GET /api/dashboard  — finance + analytics snapshot (owner only).
export async function GET(req: NextRequest) {
  const auth = await requireOwner();
  if (auth instanceof NextResponse) return auth;

  const eventIdParam = req.nextUrl.searchParams.get("eventId");

  try {
    let scope:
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
    let orderWhere: Prisma.OrderWhereInput = {};
    let expenseWhere: Prisma.ExpenseWhereInput = {};

    if (eventIdParam) {
      // Validate UUID format
      if (!isUuid(eventIdParam)) {
        return NextResponse.json({ error: "Invalid event id" }, { status: 400 });
      }

      const event = await prisma.event.findUnique({
        where: { id: eventIdParam },
      });

      if (!event) {
        return NextResponse.json({ error: "Event not found" }, { status: 404 });
      }

      scope = {
        type: "event",
        event: {
          id: event.id,
          name: event.name,
          location: event.location,
          status: event.status,
          startDate: event.startDate.toISOString().slice(0, 10),
          endDate: event.endDate ? event.endDate.toISOString().slice(0, 10) : null,
        },
      };

      orderWhere = { eventId: eventIdParam };
      expenseWhere = { eventId: eventIdParam };
    } else {
      scope = { type: "all" };
      // No filters - all orders and expenses
    }

    // Totals
    const [revenueAgg, orderCount, expenseAgg, expensesByType, pettyCashAgg] = await Promise.all([
      prisma.order.aggregate({
        where: orderWhere,
        _sum: { total: true },
      }),
      prisma.order.count({ where: orderWhere }),
      prisma.expense.aggregate({
        where: expenseWhere,
        _sum: { amount: true },
      }),
      prisma.expense.groupBy({
        by: ["type"],
        where: expenseWhere,
        _sum: { amount: true },
      }),
      prisma.pettyCashEntry.aggregate({
        where: scope.type === "event" ? { eventId: eventIdParam! } : {},
        _sum: { amount: true },
        _count: true,
      }),
    ]);

    const revenue = revenueAgg._sum.total ?? new Prisma.Decimal(0);
    const expenses = expenseAgg._sum.amount ?? new Prisma.Decimal(0);
    const pettyCashTotal = pettyCashAgg._sum.amount ?? new Prisma.Decimal(0);
    const net = revenue.sub(expenses).sub(pettyCashTotal);

    const totals = {
      revenue: toNum(revenue),
      orderCount,
      expenses: toNum(expenses),
      net: toNum(net),
    };

    const expenseBreakdown = expensesByType.map((e) => ({
      type: e.type,
      amount: toNum(e._sum.amount),
    }));

    // Payments split
    const payments = await getPaymentSplit(orderWhere);

    // Petty cash
    let pettyCashData;
    if (scope.type === "event") {
      const summary = await getEventCashSummary(eventIdParam!);
      pettyCashData = {
        total: summary.pettyCash,
        count: pettyCashAgg._count,
        cashInHand: summary.cashInHand,
      };
    } else {
      pettyCashData = {
        total: toNum(pettyCashTotal),
        count: pettyCashAgg._count,
        cashInHand: null,
      };
    }

    // Freebies
    const freebies = await getFreebieSummary(
      scope.type === "event" ? { eventId: eventIdParam! } : {}
    );

    // Top dishes (grouped by item_name, sum quantity and revenue)
    const eventSql = eventIdParam
      ? Prisma.sql`WHERE event_id = ${eventIdParam}::uuid`
      : Prisma.empty;

    const topDishesRaw = await prisma.$queryRaw<
      Array<{ item_name: string; quantity: bigint; revenue: Prisma.Decimal | string | number }>
    >`
      SELECT
        item_name,
        SUM(quantity) AS quantity,
        SUM(unit_price * quantity) AS revenue
      FROM order_items
      WHERE order_id IN (
        SELECT id FROM orders ${eventSql}
      )
      GROUP BY item_name
      ORDER BY quantity DESC, item_name ASC
      LIMIT 5
    `;

    const topDishes = topDishesRaw.map((d) => ({
      name: d.item_name,
      quantity: Number(d.quantity),
      revenue: toNum(d.revenue),
    }));

    // Revenue series
    let revenueSeries: Array<{ date: string; label: string; revenue: number }> = [];

    if (scope.type === "all") {
      // Last 14 days, zero-filled
      const days = 14;
      const now = new Date();
      const rangeStart = startOfDay(subDays(now, days - 1));
      const rangeOrders = await prisma.order.findMany({
        where: { createdAt: { gte: rangeStart, lte: endOfDay(now) } },
        select: { total: true, createdAt: true },
      });

      const buckets = new Map<string, number>();
      for (let i = 0; i < days; i++) {
        const d = format(subDays(now, days - 1 - i), "yyyy-MM-dd");
        buckets.set(d, 0);
      }
      for (const o of rangeOrders) {
        const key = format(o.createdAt, "yyyy-MM-dd");
        buckets.set(key, (buckets.get(key) ?? 0) + toNum(o.total));
      }
      revenueSeries = [...buckets.entries()].map(([date, revenue]) => ({
        date,
        label: format(new Date(date), "dd MMM"),
        revenue,
      }));
    } else {
      // Event scope: ALL event's orders, bucket by day, sort, keep last 31
      const orders = await prisma.order.findMany({
        where: orderWhere,
        select: { total: true, createdAt: true },
        orderBy: { createdAt: "asc" },
      });

      const buckets = new Map<string, number>();
      for (const o of orders) {
        const key = format(o.createdAt, "yyyy-MM-dd");
        buckets.set(key, (buckets.get(key) ?? 0) + toNum(o.total));
      }
      revenueSeries = [...buckets.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .slice(-31)
        .map(([date, revenue]) => ({
          date,
          label: format(new Date(date), "dd MMM"),
          revenue,
        }));
    }

    // Events list (for selector)
    const events = await listEvents();
    const eventsSimple = events.map((e) => ({
      id: e.id,
      name: e.name,
      status: e.status,
    }));

    return NextResponse.json({
      scope,
      totals,
      expenseBreakdown,
      payments,
      pettyCash: pettyCashData,
      freebies,
      topDishes,
      revenueSeries,
      events: eventsSimple,
    });
  } catch (e) {
    return toErrorResponse(e);
  }
}
