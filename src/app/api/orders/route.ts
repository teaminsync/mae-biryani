import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/api-auth";
import { createOrderSchema } from "@/lib/validators";
import { serializeOrder } from "@/lib/serialize";
import { dayBounds, isUuid, toNum } from "@/lib/utils";
import { createOrder } from "@/lib/orders";
import { getPaymentSplit } from "@/lib/petty-cash";
import { toErrorResponse } from "@/lib/api-errors";

export const dynamic = "force-dynamic";

// GET /api/orders  — today's direct orders or an event's orders.
export async function GET(req: NextRequest) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;

  const eventIdParam = req.nextUrl.searchParams.get("eventId");

  try {
    if (eventIdParam) {
      // Validate UUID format
      if (!isUuid(eventIdParam)) {
        return NextResponse.json({ error: "Invalid event id" }, { status: 400 });
      }

      // Fetch event
      const event = await prisma.event.findUnique({
        where: { id: eventIdParam },
        select: { id: true, name: true, status: true },
      });

      if (!event) {
        return NextResponse.json({ error: "Event not found" }, { status: 404 });
      }

      // Fetch orders for this event
      const orders = await prisma.order.findMany({
        where: { eventId: eventIdParam },
        include: {
          items: true,
          createdByUser: { select: { name: true } },
          event: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: "desc" },
      });

      const serialized = orders.map(serializeOrder);
      const total = serialized.reduce((s, o) => s + o.total, 0);
      const payments = await getPaymentSplit({ eventId: eventIdParam });

      return NextResponse.json({
        orders: serialized,
        total,
        payments,
        scope: { type: "event", event },
      });
    }

    // No eventId: check if an event is active
    const activeEvent = await prisma.event.findFirst({
      where: { status: "active" },
      select: { id: true, name: true, status: true },
    });

    if (activeEvent) {
      // Return active event's orders
      const orders = await prisma.order.findMany({
        where: { eventId: activeEvent.id },
        include: {
          items: true,
          createdByUser: { select: { name: true } },
          event: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: "desc" },
      });

      const serialized = orders.map(serializeOrder);
      const total = serialized.reduce((s, o) => s + o.total, 0);
      const payments = await getPaymentSplit({ eventId: activeEvent.id });

      return NextResponse.json({
        orders: serialized,
        total,
        payments,
        scope: { type: "event", event: activeEvent },
      });
    }

    // No active event: return today's direct orders
    const orders = await prisma.order.findMany({
      where: {
        eventId: null,
        createdAt: dayBounds(),
      },
      include: {
        items: true,
        createdByUser: { select: { name: true } },
        event: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    const serialized = orders.map(serializeOrder);
    const total = serialized.reduce((s, o) => s + o.total, 0);
    const payments = await getPaymentSplit({ eventId: null, createdAt: dayBounds() });

    return NextResponse.json({
      orders: serialized,
      total,
      payments,
      scope: { type: "today" },
    });
  } catch (e) {
    return toErrorResponse(e);
  }
}

// POST /api/orders  — create an order. Total is computed server-side from DB prices.
export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;

  const body = await req.json().catch(() => null);
  const parsed = createOrderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  try {
    const order = await createOrder(parsed.data, auth.user.id);
    return NextResponse.json(
      { order: { id: order.id, total: toNum(order.total) } },
      { status: 201 }
    );
  } catch (e) {
    return toErrorResponse(e);
  }
}
