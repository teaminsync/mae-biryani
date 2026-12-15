import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { toNum } from "@/lib/utils";

/**
 * Get payment split (cash/upi/unrecorded) for orders matching a where clause.
 */
export async function getPaymentSplit(
  where: Prisma.OrderWhereInput
): Promise<{ cash: number; upi: number; unrecorded: number }> {
  const groups = await prisma.order.groupBy({
    by: ["paymentMethod"],
    where,
    _sum: { total: true },
  });

  const cash = groups.find((g) => g.paymentMethod === "cash")?._sum.total ?? new Prisma.Decimal(0);
  const upi = groups.find((g) => g.paymentMethod === "upi")?._sum.total ?? new Prisma.Decimal(0);
  const unrecorded = groups.find((g) => g.paymentMethod === null)?._sum.total ?? new Prisma.Decimal(0);

  return {
    cash: toNum(cash),
    upi: toNum(upi),
    unrecorded: toNum(unrecorded),
  };
}

/**
 * Get event cash summary: cash sales, UPI sales, unrecorded sales, petty cash given out, cash in hand.
 */
export async function getEventCashSummary(eventId: string): Promise<{
  cashSales: number;
  upiSales: number;
  unrecordedSales: number;
  pettyCash: number;
  cashInHand: number;
}> {
  const [orderGroups, pettyCashAgg] = await Promise.all([
    prisma.order.groupBy({
      by: ["paymentMethod"],
      where: { eventId },
      _sum: { total: true },
    }),
    prisma.pettyCashEntry.aggregate({
      where: { eventId },
      _sum: { amount: true },
    }),
  ]);

  const cashSales = orderGroups.find((g) => g.paymentMethod === "cash")?._sum.total ?? new Prisma.Decimal(0);
  const upiSales = orderGroups.find((g) => g.paymentMethod === "upi")?._sum.total ?? new Prisma.Decimal(0);
  const unrecordedSales = orderGroups.find((g) => g.paymentMethod === null)?._sum.total ?? new Prisma.Decimal(0);
  const pettyCash = pettyCashAgg._sum.amount ?? new Prisma.Decimal(0);

  // Decimal arithmetic, then convert
  const cashInHand = cashSales.sub(pettyCash);

  return {
    cashSales: toNum(cashSales),
    upiSales: toNum(upiSales),
    unrecordedSales: toNum(unrecordedSales),
    pettyCash: toNum(pettyCash),
    cashInHand: toNum(cashInHand),
  };
}

/**
 * Create a petty cash entry. Must have an active event.
 */
export async function createPettyCash(
  input: { amount: number; note: string },
  userId: string
): Promise<{ id: string; amount: number; note: string; createdAt: string; createdBy: string }> {
  return prisma.$transaction(async (tx) => {
    const activeEvent = await tx.event.findFirst({
      where: { status: "active" },
      select: { id: true },
    });

    if (!activeEvent) {
      throw new ConflictError(
        "Start an event first - petty cash is recorded against the running event."
      );
    }

    const entry = await tx.pettyCashEntry.create({
      data: {
        eventId: activeEvent.id,
        amount: new Prisma.Decimal(input.amount),
        note: input.note,
        createdBy: userId,
      },
      include: {
        createdByUser: { select: { name: true } },
      },
    });

    return {
      id: entry.id,
      amount: toNum(entry.amount),
      note: entry.note,
      createdAt: entry.createdAt.toISOString(),
      createdBy: entry.createdByUser.name,
    };
  });
}

/**
 * List petty cash entries for an event (newest first).
 */
export async function listPettyCash(eventId: string): Promise<
  Array<{ id: string; amount: number; note: string; createdAt: string; createdBy: string }>
> {
  const entries = await prisma.pettyCashEntry.findMany({
    where: { eventId },
    include: {
      createdByUser: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return entries.map((e) => ({
    id: e.id,
    amount: toNum(e.amount),
    note: e.note,
    createdAt: e.createdAt.toISOString(),
    createdBy: e.createdByUser.name,
  }));
}

/**
 * Delete a petty cash entry.
 */
export async function deletePettyCash(id: string): Promise<void> {
  try {
    await prisma.pettyCashEntry.delete({ where: { id } });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2025") {
      throw new NotFoundError("Entry not found");
    }
    throw e;
  }
}
