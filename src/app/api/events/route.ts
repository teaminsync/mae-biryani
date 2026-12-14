import { NextRequest, NextResponse } from "next/server";
import { requireOwner } from "@/lib/api-auth";
import { createEventSchema } from "@/lib/validators";
import { createEvent, listEvents } from "@/lib/events";
import { serializeEvent } from "@/lib/serialize";
import { toErrorResponse } from "@/lib/api-errors";

export const dynamic = "force-dynamic";

// GET /api/events  — list all events (owner only).
export async function GET(_req: NextRequest) {
  const auth = await requireOwner();
  if (auth instanceof NextResponse) return auth;

  try {
    const events = await listEvents();
    return NextResponse.json({ events });
  } catch (e) {
    return toErrorResponse(e);
  }
}

// POST /api/events  — create an event (owner only).
export async function POST(req: NextRequest) {
  const auth = await requireOwner();
  if (auth instanceof NextResponse) return auth;

  const body = await req.json().catch(() => null);
  const parsed = createEventSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  try {
    const event = await createEvent(parsed.data);
    return NextResponse.json({ event: serializeEvent(event) }, { status: 201 });
  } catch (e) {
    return toErrorResponse(e);
  }
}
