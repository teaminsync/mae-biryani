import { NextRequest, NextResponse } from "next/server";
import { requireOwner } from "@/lib/api-auth";
import { pettyCashSchema } from "@/lib/validators";
import { isUuid } from "@/lib/utils";
import { createPettyCash, listPettyCash, getEventCashSummary } from "@/lib/petty-cash";
import { toErrorResponse } from "@/lib/api-errors";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

// GET /api/petty-cash?eventId=<uuid optional>
export async function GET(req: NextRequest) {
  const auth = await requireOwner();
  if (auth instanceof NextResponse) return auth;

  const eventIdParam = req.nextUrl.searchParams.get("eventId");

  try {
    let event;

    if (eventIdParam) {
      // Validate UUID
      if (!isUuid(eventIdParam)) {
        return NextResponse.json({ error: "Invalid event id" }, { status: 400 });
      }

      // Fetch event
      event = await prisma.event.findUnique({
        where: { id: eventIdParam },
        select: { id: true, name: true, status: true },
      });

      if (!event) {
        return NextResponse.json({ error: "Event not found" }, { status: 404 });
      }
    } else {
      // No eventId: get the active event
      event = await prisma.event.findFirst({
        where: { status: "active" },
        select: { id: true, name: true, status: true },
      });
    }

    // No event at all
    if (!event) {
      return NextResponse.json({
        event: null,
        entries: [],
        summary: null,
      });
    }

    // Fetch entries and summary for the event
    const [entries, summary] = await Promise.all([
      listPettyCash(event.id),
      getEventCashSummary(event.id),
    ]);

    return NextResponse.json({ event, entries, summary });
  } catch (e) {
    return toErrorResponse(e);
  }
}

// POST /api/petty-cash
export async function POST(req: NextRequest) {
  const auth = await requireOwner();
  if (auth instanceof NextResponse) return auth;

  const body = await req.json().catch(() => null);
  const parsed = pettyCashSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  try {
    const entry = await createPettyCash(parsed.data, auth.user.id);
    return NextResponse.json({ entry }, { status: 201 });
  } catch (e) {
    return toErrorResponse(e);
  }
}
