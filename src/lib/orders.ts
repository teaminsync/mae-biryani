import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { PHONE_REGEX } from "@/lib/validators";

/** Thrown when order input is invalid (maps to HTTP 422). */
export class OrderInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OrderInputError";
  }
}

/** Thrown when a requested resource is not found (maps to HTTP 404). */
export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotFoundError";
  }
}

/** Thrown when attempting to remove the last item from an order (maps to HTTP 400). */
export class LastItemError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LastItemError";
  }
}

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
    },
  });
}

type CreateOrderInput = {
  orderType: "walk_in" | "pre_order";
  customerName?: string | null;
  customerPhone?: string | null;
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

    return tx.order.create({
      data: {
        total,
        orderType: input.orderType,
        customerName,
        customerPhone,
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
};

/**
 * Update order metadata (type, customer details) with business rules:
 * - walk_in orders have null customer fields
 * - pre_order orders require both name and valid phone
 */
export async function updateOrder(orderId: string, input: UpdateOrderInput) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      select: {
        orderType: true,
        customerName: true,
        customerPhone: true,
      },
    });

    // Determine resulting order type
    const resultingType = input.orderType ?? existing.orderType;

    let customerName: string | null;
    let customerPhone: string | null;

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

    return tx.order.update({
      where: { id: orderId },
      data: {
        orderType: resultingType,
        customerName,
        customerPhone,
      },
      select: {
        id: true,
        orderType: true,
        customerName: true,
        customerPhone: true,
      },
    });
  });
}

