import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/api-auth";
import { updateOrderSchema } from "@/lib/validators";
import { serializeOrder } from "@/lib/serialize";
import { updateOrder } from "@/lib/orders";
import { toErrorResponse } from "@/lib/api-errors";

export const dynamic = "force-dynamic";

// GET /api/orders/:id  — a single order with its items.
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;

  const { id } = await params;

  try {
    const order = await prisma.order.findUniqueOrThrow({
      where: { id },
      include: {
        items: true,
        createdByUser: { select: { name: true } },
        event: { select: { id: true, name: true } },
      },
    });

    return NextResponse.json({ order: serializeOrder(order) });
  } catch (e) {
    return toErrorResponse(e);
  }
}

// PATCH /api/orders/:id  — update orderType, customerName, customerPhone, paymentMethod, eventId.
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;

  const { id } = await params;

  const body = await req.json().catch(() => null);
  const parsed = updateOrderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  // Check permission: only owner can change eventId
  if (
    "eventId" in parsed.data &&
    auth.user.role !== "owner"
  ) {
    return NextResponse.json(
      { error: "Only the owner can move an order to an event." },
      { status: 403 }
    );
  }

  try {
    const order = await updateOrder(id, parsed.data);
    return NextResponse.json({ order });
  } catch (e) {
    return toErrorResponse(e);
  }
}

// DELETE /api/orders/:id  — remove a cancelled order.
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;

  const { id } = await params;

  try {
    await prisma.order.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return toErrorResponse(e);
  }
}
