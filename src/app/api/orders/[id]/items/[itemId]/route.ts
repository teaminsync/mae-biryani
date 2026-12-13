import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/api-auth";
import { serializeOrder } from "@/lib/serialize";
import { removeItem } from "@/lib/orders";
import { toErrorResponse } from "@/lib/api-errors";

export const dynamic = "force-dynamic";

// DELETE /api/orders/:id/items/:itemId — remove a single line item.
export async function DELETE(
  _req: NextRequest,
  { params }: { params: { id: string; itemId: string } }
) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;

  try {
    const order = await removeItem(params.id, params.itemId);
    return NextResponse.json({ order: serializeOrder(order) });
  } catch (e) {
    return toErrorResponse(e);
  }
}
