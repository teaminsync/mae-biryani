import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/api-auth";
import { getActiveEvent } from "@/lib/events";

export const dynamic = "force-dynamic";

// GET /api/events/active  — get the currently active event (any logged-in user).
export async function GET(_req: NextRequest) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;

  const event = await getActiveEvent();

  if (!event) {
    return NextResponse.json({ event: null });
  }

  return NextResponse.json({
    event: {
      id: event.id,
      name: event.name,
      location: event.location,
    },
  });
}
