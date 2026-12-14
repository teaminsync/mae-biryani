import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/api-auth";
import { serializeOrder } from "@/lib/serialize";
import { appendItems } from "@/lib/orders";
import { orderLineSchema } from "@/lib/validators";
import { toErrorResponse } from "@/lib/api-errors";

export const dynamic = "force-dynamic";

const addItemsSchema = z.object({
  items: z
    .array(orderLineSchema)
    .min(1, "Add at least one item"),
});

// POST /api/orders/:id/items  — append follow-up items to an existing order.
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;

  const { id } = await params;

  const body = await req.json().catch(() => null);
  const parsed = addItemsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  try {
    const order = await appendItems(id, parsed.data.items);
    return NextResponse.json({ order: serializeOrder(order) });
  } catch (e) {
    return toErrorResponse(e);
  }
}
