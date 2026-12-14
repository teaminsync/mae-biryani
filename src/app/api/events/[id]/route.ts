import { NextRequest, NextResponse } from "next/server";
import { requireOwner } from "@/lib/api-auth";
import { updateEventSchema } from "@/lib/validators";
import { updateEvent, deleteEvent } from "@/lib/events";
import { serializeEvent } from "@/lib/serialize";
import { toErrorResponse } from "@/lib/api-errors";

export const dynamic = "force-dynamic";

// PATCH /api/events/:id  — update an event (owner only).
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireOwner();
  if (auth instanceof NextResponse) return auth;

  const { id } = await params;

  const body = await req.json().catch(() => null);
  const parsed = updateEventSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  try {
    const event = await updateEvent(id, parsed.data);
    return NextResponse.json({ event: serializeEvent(event) });
  } catch (e) {
    return toErrorResponse(e);
  }
}

// DELETE /api/events/:id  — delete an event (owner only).
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireOwner();
  if (auth instanceof NextResponse) return auth;

  const { id } = await params;

  try {
    await deleteEvent(id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return toErrorResponse(e);
  }
}
