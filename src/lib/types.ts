export type MenuSize = {
  id: string;
  label: string;
  price: number;
};

export type MenuItem = {
  id: string;
  name: string;
  category: string;
  isActive: boolean;
  sizes: MenuSize[];
};

export type OrderType = "walk_in" | "pre_order";

export type EventStatus = "planned" | "active" | "closed";

export type EventItem = {
  id: string;
  name: string;
  location: string;
  startDate: string;
  endDate: string | null;
  notes: string;
  status: EventStatus;
  orderCount: number;
  revenue: number;
  expenses: number;
};

// Shape sent to the API when saving/appending order items.
export type PayloadItem = {
  sizeId: string;
  quantity: number;
};

// A line in the in-progress order cart.
export type CartLine = {
  key: string; // sizeId — identifies a mergeable line
  sizeId: string;
  menuItemId: string;
  baseName: string;
  sizeLabel: string;
  unitPrice: number; // display only, never sent to server
  quantity: number;
};

/** Display name for a cart line. */
export function lineName(line: Pick<CartLine, "baseName" | "sizeLabel">) {
  return `${line.baseName} (${line.sizeLabel})`;
}
