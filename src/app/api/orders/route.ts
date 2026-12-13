import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/api-auth";
import { createOrderSchema } from "@/lib/validators";
import { serializeOrder } from "@/lib/serialize";
import { dayBounds, toNum } from "@/lib/utils";
import { createOrder } from "@/lib/orders";
import { toErrorResponse } from "@/lib/api-errors";

export const dynamic = "force-dynamic";

// GET /api/orders  — today's orders (default) with items, newest first.
export async function GET(_req: NextRequest) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;

  const orders = await prisma.order.findMany({
    where: { createdAt: dayBounds() },
    include: {
      items: true,
      createdByUser: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  const serialized = orders.map(serializeOrder);
  const dailyTotal = serialized.reduce((s, o) => s + o.total, 0);

  return NextResponse.json({ orders: serialized, dailyTotal });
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
