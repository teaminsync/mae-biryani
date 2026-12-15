import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { PHONE_REGEX } from "@/lib/validators";
import { OrderInputError, NotFoundError, LastItemError } from "@/lib/errors";
import { assertEventExists } from "@/lib/events";

type InputLine = {
  sizeId: string;
  quantity: number;
};

type ResolvedLine = {
  menuItemId: string;
  itemName: string;
  sizeLabel: string;
  unitPrice: Prisma.Decimal;
  quantity: number;
};

/**
 * Resolve size IDs to menu item details with prices from the DB.
 * Throws OrderInputError if any size is missing or its item is inactive.
 */
export async function resolveLines(
  tx: Prisma.TransactionClient,
  lines: InputLine[]
): Promise<ResolvedLine[]> {
  const sizeIds = lines.map((l) => l.sizeId);

  const sizes = await tx.menuItemSize.findMany({
    where: { id: { in: sizeIds } },
    include: {
      menuItem: {
        select: {
          id: true,
          name: true,
          isActive: true,
        },
      },
    },
  });

  const sizeMap = new Map(sizes.map((s) => [s.id, s]));

  const resolved: ResolvedLine[] = [];
  for (const line of lines) {
    const size = sizeMap.get(line.sizeId);
    if (!size) {
      throw new OrderInputError(
        "An item on this order is no longer on the menu. Refresh and try again."
      );
    }
    if (!size.menuItem.isActive) {
      throw new OrderInputError(
        `${size.menuItem.name} is no longer available.`
      );
    }
    resolved.push({
      menuItemId: size.menuItem.id,
      itemName: size.menuItem.name,
      sizeLabel: size.label,
      unitPrice: size.price,
      quantity: line.quantity,
    });
  }

  return resolved;
}

/** Compute order total from items using Prisma.Decimal. */
export function sumTotal(
  items: Array<{ unitPrice: Prisma.Decimal; quantity: number }>
): Prisma.Decimal {
  return items.reduce(
    (sum, item) => sum.add(item.unitPrice.mul(item.quantity)),
    new Prisma.Decimal(0)
  );
}

/** Recalculate and update an order's total from its items. */
export async function recalcTotal(
  tx: Prisma.TransactionClient,
  orderId: string
) {
  const items = await tx.orderItem.findMany({
    where: { orderId },
    select: { unitPrice: true, quantity: true },
  });

  const total = sumTotal(items);

  return tx.order.update({
    where: { id: orderId },
    data: { total },
    include: {
      items: true,
      createdByUser: { select: { name: true } },
      event: { select: { id: true, name: true } },
    },
  });
}

type CreateOrderInput = {
  orderType: "walk_in" | "pre_order";
  customerName?: string | null;
  customerPhone?: string | null;
  paymentMethod: "cash" | "upi";
  items: InputLine[];
};

/** Create a new order with resolved items and computed total. */
export async function createOrder(input: CreateOrderInput, userId: string) {
  return prisma.$transaction(async (tx) => {
    const resolved = await resolveLines(tx, input.items);
    const total = sumTotal(resolved);

    // Trim and normalize customer fields
    const customerName =
      input.orderType === "walk_in"
        ? null
        : (input.customerName?.trim() || null);
    const customerPhone =
      input.orderType === "walk_in"
        ? null
        : (input.customerPhone?.trim() || null);

    // Look up the active event
    const activeEvent = await tx.event.findFirst({
      where: { status: "active" },
      select: { id: true, name: true },
    });

    return tx.order.create({
      data: {
        total,
        orderType: input.orderType,
        customerName,
        customerPhone,
        paymentMethod: input.paymentMethod,
        eventId: activeEvent?.id ?? null,
        createdBy: userId,
        items: {
          create: resolved.map((r) => ({
            menuItemId: r.menuItemId,
            itemName: r.itemName,
            sizeLabel: r.sizeLabel,
            unitPrice: r.unitPrice,
            quantity: r.quantity,
          })),
        },
      },
      include: {
        items: true,
        createdByUser: { select: { name: true } },
        event: { select: { id: true, name: true } },
      },
    });
  });
}

/** Append items to an existing order and recalculate the total. */
export async function appendItems(orderId: string, lines: InputLine[]) {
  return prisma.$transaction(async (tx) => {
    // Ensure the order exists
    await tx.order.findUniqueOrThrow({ where: { id: orderId } });

    const resolved = await resolveLines(tx, lines);

    await tx.orderItem.createMany({
      data: resolved.map((r) => ({
        orderId,
        menuItemId: r.menuItemId,
        itemName: r.itemName,
        sizeLabel: r.sizeLabel,
        unitPrice: r.unitPrice,
        quantity: r.quantity,
      })),
    });

    return recalcTotal(tx, orderId);
  });
}

/** Remove a single item from an order. Blocks if it's the last item. */
export async function removeItem(orderId: string, itemId: string) {
  return prisma.$transaction(async (tx) => {
    const item = await tx.orderItem.findUnique({
      where: { id: itemId },
      select: { orderId: true },
    });

    if (!item || item.orderId !== orderId) {
      throw new NotFoundError("Item not found");
    }

    const count = await tx.orderItem.count({ where: { orderId } });
    if (count <= 1) {
      throw new LastItemError("Can't remove the last item - delete the order instead.");
    }

    await tx.orderItem.delete({ where: { id: itemId } });

    return recalcTotal(tx, orderId);
  });
}

type UpdateOrderInput = {
  orderType?: "walk_in" | "pre_order";
  customerName?: string | null;
  customerPhone?: string | null;
  paymentMethod?: "cash" | "upi";
  eventId?: string | null;
};

/**
 * Update order metadata (type, customer details, event, payment method) with business rules:
 * - walk_in orders have null customer fields
 * - pre_order orders require both name and valid phone
 * - eventId can be assigned to move an order to an event
 * - paymentMethod can be changed without affecting customer fields
 */
export async function updateOrder(orderId: string, input: UpdateOrderInput) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      select: {
        orderType: true,
        customerName: true,
        customerPhone: true,
        eventId: true,
        paymentMethod: true,
      },
    });

    // Validate eventId if provided
    if (input.eventId !== undefined && input.eventId !== null) {
      await assertEventExists(input.eventId);
    }

    // If the input contains NONE of orderType/customerName/customerPhone, skip customer logic
    const hasCustomerFields =
      input.orderType !== undefined ||
      input.customerName !== undefined ||
      input.customerPhone !== undefined;

    let customerName: string | null | undefined;
    let customerPhone: string | null | undefined;
    let resultingType: "walk_in" | "pre_order" | undefined;

    if (hasCustomerFields) {
      // Determine resulting order type
      resultingType = input.orderType ?? existing.orderType;

      if (resultingType === "walk_in") {
        // walk_in orders always have null customer fields
        customerName = null;
        customerPhone = null;
      } else {
        // pre_order: use provided values or fall back to existing, then trim/normalize
        customerName =
          input.customerName !== undefined
            ? (input.customerName?.trim() || null)
            : existing.customerName;
        customerPhone =
          input.customerPhone !== undefined
            ? (input.customerPhone?.trim() || null)
            : existing.customerPhone;

        // Validate pre-order requirements
        if (!customerName || !customerPhone) {
          throw new OrderInputError(
            "Pre-orders need a customer name and a valid phone number."
          );
        }
        if (!PHONE_REGEX.test(customerPhone)) {
          throw new OrderInputError(
            "Pre-orders need a customer name and a valid phone number."
          );
        }
      }
    }

    const updateData: Prisma.OrderUpdateInput = {};
    if (resultingType !== undefined) updateData.orderType = resultingType;
    if (customerName !== undefined) updateData.customerName = customerName;
    if (customerPhone !== undefined) updateData.customerPhone = customerPhone;
    if (input.paymentMethod !== undefined) updateData.paymentMethod = input.paymentMethod;
    if (input.eventId !== undefined) {
      updateData.event = input.eventId
        ? { connect: { id: input.eventId } }
        : { disconnect: true };
    }

    return tx.order.update({
      where: { id: orderId },
      data: updateData,
      select: {
        id: true,
        orderType: true,
        customerName: true,
        customerPhone: true,
        paymentMethod: true,
        eventId: true,
      },
    });
  });
}

