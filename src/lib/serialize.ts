import { toNum } from "@/lib/utils";

type OrderItemRow = {
  id: string;
  itemName: string;
  sizeLabel: string;
  unitPrice: unknown;
  quantity: number;
};

type OrderRow = {
  id: string;
  total: unknown;
  orderType: string;
  customerName: string | null;
  customerPhone: string | null;
  createdAt: Date;
  items: OrderItemRow[];
  createdByUser?: { name: string } | null;
};

/** Consistent JSON shape for an order across list + detail endpoints. */
export function serializeOrder(order: OrderRow) {
  return {
    id: order.id,
    total: toNum(order.total),
    orderType: order.orderType,
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    createdAt: order.createdAt.toISOString(),
    createdBy: order.createdByUser?.name ?? "—",
    items: order.items.map((it) => ({
      id: it.id,
      itemName: it.itemName,
      sizeLabel: it.sizeLabel,
      unitPrice: toNum(it.unitPrice),
      quantity: it.quantity,
    })),
  };
}

type MenuItemRow = {
  id: string;
  name: string;
  category: string;
  isActive: boolean;
  sizes: Array<{
    id: string;
    label: string;
    price: unknown;
    sortOrder: number;
  }>;
};

/** Serialize a menu item with its sizes. */
export function serializeMenuItem(item: MenuItemRow) {
  return {
    id: item.id,
    name: item.name,
    category: item.category,
    isActive: item.isActive,
    sizes: item.sizes
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((s) => ({
        id: s.id,
        label: s.label,
        price: toNum(s.price),
      })),
  };
}
