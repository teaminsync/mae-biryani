import { NextRequest, NextResponse } from "next/server";
import { requireOwner } from "@/lib/api-auth";
import { deletePettyCash } from "@/lib/petty-cash";
import { toErrorResponse } from "@/lib/api-errors";

export const dynamic = "force-dynamic";

// DELETE /api/petty-cash/:id
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireOwner();
  if (auth instanceof NextResponse) return auth;

  const { id } = await params;

  try {
    await deletePettyCash(id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return toErrorResponse(e);
  }
}
