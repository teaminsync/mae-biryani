import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { NotFoundError, ConflictError } from "@/lib/errors";
import { toNum } from "@/lib/utils";
import { format } from "date-fns";

const ADVISORY_LOCK_ID = 727001;

/** Get the currently active event, or null. */
export async function getActiveEvent(
  client: Pick<Prisma.TransactionClient, "event"> = prisma
) {
  return client.event.findFirst({
    where: { status: "active" },
  });
}

type CreateEventInput = {
  name: string;
  location: string;
  startDate: string;
  endDate?: string | null;
  notes?: string;
  startNow?: boolean;
};

/** Create a new event (planned by default, or active if startNow is true). */
export async function createEvent(input: CreateEventInput) {
  return prisma.$transaction(async (tx) => {
    if (input.startNow) {
      // Take advisory lock and enforce single-active rule
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ADVISORY_LOCK_ID})`;
      const existing = await getActiveEvent(tx);
      if (existing) {
        throw new ConflictError(
          `Close "${existing.name}" before starting another event.`
        );
      }
    }

    return tx.event.create({
      data: {
        name: input.name,
        location: input.location,
        startDate: new Date(input.startDate),
        endDate: input.endDate ? new Date(input.endDate) : null,
        notes: input.notes ?? "",
        status: input.startNow ? "active" : "planned",
      },
    });
  });
}

type UpdateEventInput = {
  name?: string;
  location?: string;
  startDate?: string;
  endDate?: string | null;
  notes?: string;
  status?: "planned" | "active" | "closed";
};

/** Update an event's fields and/or status with transition validation. */
export async function updateEvent(id: string, input: UpdateEventInput) {
  return prisma.$transaction(async (tx) => {
    const event = await tx.event.findUnique({ where: { id } });
    if (!event) {
      throw new NotFoundError("Event not found");
    }

    const statusChanging = input.status !== undefined && input.status !== event.status;

    if (statusChanging) {
      // Take advisory lock for status transitions
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ADVISORY_LOCK_ID})`;

      // Validate transitions
      const from = event.status;
      const to = input.status!;

      if (from === "planned" && to === "closed") {
        throw new ConflictError("That status change isn't allowed.");
      }
      if (from === "closed" && to === "planned") {
        throw new ConflictError("That status change isn't allowed.");
      }
      if (from === "active" && to === "planned") {
        throw new ConflictError("That status change isn't allowed.");
      }

      // Enforce single-active rule when transitioning TO active
      if (to === "active") {
        const existing = await getActiveEvent(tx);
        if (existing && existing.id !== id) {
          throw new ConflictError(
            `Close "${existing.name}" before starting another event.`
          );
        }
      }
    }

    // Build update data
    const updateData: Prisma.EventUpdateInput = {};

    if (input.name !== undefined) updateData.name = input.name;
    if (input.location !== undefined) updateData.location = input.location;
    if (input.startDate !== undefined) updateData.startDate = new Date(input.startDate);
    if (input.endDate !== undefined) {
      updateData.endDate = input.endDate ? new Date(input.endDate) : null;
    }
    if (input.notes !== undefined) updateData.notes = input.notes;

    // Handle status
    if (input.status !== undefined) {
      updateData.status = input.status;

      // When closing an event without an endDate, set it to today
      if (input.status === "closed" && !event.endDate && input.endDate === undefined) {
        const today = format(new Date(), "yyyy-MM-dd");
        updateData.endDate = new Date(today);
      }
    }

    return tx.event.update({
      where: { id },
      data: updateData,
    });
  });
}

/** Delete an event (only allowed when it has no orders, expenses, petty cash or freebies). */
export async function deleteEvent(id: string) {
  const event = await prisma.event.findUnique({
    where: { id },
    select: {
      _count: {
        select: { orders: true, expenses: true, pettyCash: true, freebies: true },
      },
    },
  });

  if (!event) {
    throw new NotFoundError("Event not found");
  }

  if (event._count.orders > 0 || event._count.expenses > 0 || event._count.pettyCash > 0 || event._count.freebies > 0) {
    throw new ConflictError(
      "This event has orders, expenses, petty cash or freebies. Close it instead."
    );
  }

  await prisma.event.delete({ where: { id } });
}

/** List all events with order count, revenue, and expenses. */
export async function listEvents() {
  const events = await prisma.event.findMany({
    select: {
      id: true,
      name: true,
      location: true,
      startDate: true,
      endDate: true,
      notes: true,
      status: true,
    },
  });

  // Group orders and expenses by eventId
  const [orderStats, expenseStats] = await Promise.all([
    prisma.order.groupBy({
      by: ["eventId"],
      where: { eventId: { not: null } },
      _count: true,
      _sum: { total: true },
    }),
    prisma.expense.groupBy({
      by: ["eventId"],
      where: { eventId: { not: null } },
      _sum: { amount: true },
    }),
  ]);

  const orderMap = new Map(
    orderStats.map((o) => [
      o.eventId!,
      { count: o._count, revenue: toNum(o._sum.total) },
    ])
  );

  const expenseMap = new Map(
    expenseStats.map((e) => [e.eventId!, toNum(e._sum.amount)])
  );

  const enriched = events.map((e) => {
    const orderData = orderMap.get(e.id) || { count: 0, revenue: 0 };
    const expenseTotal = expenseMap.get(e.id) || 0;

    return {
      id: e.id,
      name: e.name,
      location: e.location,
      startDate: e.startDate.toISOString().slice(0, 10),
      endDate: e.endDate ? e.endDate.toISOString().slice(0, 10) : null,
      notes: e.notes,
      status: e.status as "planned" | "active" | "closed",
      orderCount: orderData.count,
      revenue: orderData.revenue,
      expenses: expenseTotal,
    };
  });

  // Sort: active first, then planned by startDate asc, then closed by startDate desc
  return enriched.sort((a, b) => {
    if (a.status === "active" && b.status !== "active") return -1;
    if (b.status === "active" && a.status !== "active") return 1;

    if (a.status === "planned" && b.status === "planned") {
      return a.startDate.localeCompare(b.startDate);
    }

    if (a.status === "closed" && b.status === "closed") {
      return b.startDate.localeCompare(a.startDate);
    }

    if (a.status === "planned") return -1;
    if (b.status === "planned") return 1;

    return 0;
  });
}

/** Throw NotFoundError if the event doesn't exist. */
export async function assertEventExists(id: string) {
  const event = await prisma.event.findUnique({
    where: { id },
    select: { id: true },
  });
  if (!event) {
    throw new NotFoundError("Event not found");
  }
}
