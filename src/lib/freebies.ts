import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { toNum } from "@/lib/utils";
import { resolveLines } from "@/lib/orders";

/**
 * Create a freebie entry. Must have an active event.
 */
export async function createFreebie(
  input: { sizeId: string; quantity: number; recipient: string },
  userId: string
): Promise<{
  id: string;
  itemName: string;
  sizeLabel: string;
  unitPrice: number;
  quantity: number;
  value: number;
  recipient: string;
  createdAt: string;
  createdBy: string;
}> {
  return prisma.$transaction(async (tx) => {
    const activeEvent = await tx.event.findFirst({
      where: { status: "active" },
      select: { id: true },
    });

    if (!activeEvent) {
      throw new ConflictError(
        "Start an event first - freebies are recorded against the running event."
      );
    }

    const [line] = await resolveLines(tx, [{ sizeId: input.sizeId, quantity: input.quantity }]);

    const entry = await tx.freebieEntry.create({
      data: {
        eventId: activeEvent.id,
        menuItemId: line.menuItemId,
        itemName: line.itemName,
        sizeLabel: line.sizeLabel,
        unitPrice: line.unitPrice,
        quantity: input.quantity,
        recipient: input.recipient,
        createdBy: userId,
      },
      include: {
        createdByUser: { select: { name: true } },
      },
    });

    const value = line.unitPrice.mul(input.quantity);

    return {
      id: entry.id,
      itemName: entry.itemName,
      sizeLabel: entry.sizeLabel,
      unitPrice: toNum(entry.unitPrice),
      quantity: entry.quantity,
      value: toNum(value),
      recipient: entry.recipient,
      createdAt: entry.createdAt.toISOString(),
      createdBy: entry.createdByUser.name,
    };
  });
}

/**
 * List freebie entries for an event (newest first).
 */
export async function listFreebies(eventId: string): Promise<
  Array<{
    id: string;
    itemName: string;
    sizeLabel: string;
    unitPrice: number;
    quantity: number;
    value: number;
    recipient: string;
    createdAt: string;
    createdBy: string;
  }>
> {
  const entries = await prisma.freebieEntry.findMany({
    where: { eventId },
    include: {
      createdByUser: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return entries.map((e) => {
    const value = e.unitPrice.mul(e.quantity);
    return {
      id: e.id,
      itemName: e.itemName,
      sizeLabel: e.sizeLabel,
      unitPrice: toNum(e.unitPrice),
      quantity: e.quantity,
      value: toNum(value),
      recipient: e.recipient,
      createdAt: e.createdAt.toISOString(),
      createdBy: e.createdByUser.name,
    };
  });
}

/**
 * Get freebie summary: count (sum of quantity) and value (sum of unitPrice * quantity).
 */
export async function getFreebieSummary(
  where: Prisma.FreebieEntryWhereInput
): Promise<{ count: number; value: number }> {
  const entries = await prisma.freebieEntry.findMany({
    where,
    select: { quantity: true, unitPrice: true },
  });

  let totalQty = 0;
  let totalValue = new Prisma.Decimal(0);

  for (const e of entries) {
    totalQty += e.quantity;
    totalValue = totalValue.add(e.unitPrice.mul(e.quantity));
  }

  return {
    count: totalQty,
    value: toNum(totalValue),
  };
}

/**
 * Delete a freebie entry.
 */
export async function deleteFreebie(id: string): Promise<void> {
  try {
    await prisma.freebieEntry.delete({ where: { id } });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2025") {
      throw new NotFoundError("Entry not found");
    }
    throw e;
  }
}
