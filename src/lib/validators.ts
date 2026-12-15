import { z } from "zod";
import { EXPENSE_TYPE_VALUES } from "@/lib/expense-types";
import { PAYMENT_METHOD_VALUES } from "@/lib/payment-types";

export const orderLineSchema = z.object({
  sizeId: z.string().uuid(),
  quantity: z.number().int().min(1).max(99),
});

export const PHONE_REGEX = /^[0-9+()\-\s]{7,20}$/;

export const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const dateString = z
  .string()
  .regex(DATE_REGEX, "Invalid date format")
  .refine((s) => !Number.isNaN(Date.parse(s)), { message: "Invalid date" });

export const createOrderSchema = z
  .object({
    orderType: z.enum(["walk_in", "pre_order"]).default("walk_in"),
    customerName: z.string().trim().max(120).nullable().optional(),
    customerPhone: z.string().trim().max(20).nullable().optional(),
    paymentMethod: z.enum(PAYMENT_METHOD_VALUES),
    items: z.array(orderLineSchema).min(1).max(50),
  })
  .superRefine((data, ctx) => {
    if (data.orderType === "pre_order") {
      const name = data.customerName?.trim() || "";
      const phone = data.customerPhone?.trim() || "";

      if (!name) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Customer name is required for pre-orders",
          path: ["customerName"],
        });
      }

      if (!phone) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Customer phone is required for pre-orders",
          path: ["customerPhone"],
        });
      } else if (!PHONE_REGEX.test(phone)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Enter a valid phone number",
          path: ["customerPhone"],
        });
      }
    }
  });

export const updateOrderSchema = z
  .object({
    orderType: z.enum(["walk_in", "pre_order"]).optional(),
    customerName: z.string().trim().max(120).nullable().optional(),
    customerPhone: z.string().trim().max(20).nullable().optional(),
    paymentMethod: z.enum(PAYMENT_METHOD_VALUES).optional(),
    eventId: z.string().uuid().nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "No fields to update",
  })
  .superRefine((data, ctx) => {
    if (data.customerPhone !== undefined) {
      const phone = data.customerPhone?.trim() || "";
      if (phone && !PHONE_REGEX.test(phone)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Enter a valid phone number",
          path: ["customerPhone"],
        });
      }
    }
  });

const menuSizeSchema = z.object({
  id: z.string().uuid().optional(),
  label: z.string().trim().min(1).max(40),
  price: z.number().positive().max(100000),
});

const baseMenuItemSchema = z.object({
  name: z.string().trim().min(1),
  category: z.string().trim().min(1),
  isActive: z.boolean().default(true),
  sizes: z.array(menuSizeSchema).min(1).max(10),
});

export const menuItemSchema = baseMenuItemSchema.refine(
  (data) => {
    const labels = data.sizes.map((s) => s.label.toLowerCase().trim());
    return new Set(labels).size === labels.length;
  },
  {
    message: "Size labels must be unique",
    path: ["sizes"],
  }
);

export const menuItemUpdateSchema = baseMenuItemSchema
  .partial()
  .refine(
    (data) => {
      if (!data.sizes) return true;
      const labels = data.sizes.map((s) => s.label.toLowerCase().trim());
      return new Set(labels).size === labels.length;
    },
    {
      message: "Size labels must be unique",
      path: ["sizes"],
    }
  )
  .refine(
    (data) => {
      if (!data.sizes) return true;
      return data.sizes.length >= 1;
    },
    {
      message: "At least one size is required",
      path: ["sizes"],
    }
  );

export const expenseSchema = z.object({
  type: z.enum(EXPENSE_TYPE_VALUES),
  amount: z.number().positive(),
  note: z.string().max(500).optional().default(""),
  spentOn: z.string().refine((s) => !Number.isNaN(Date.parse(s)), {
    message: "Invalid date",
  }),
  eventId: z.string().uuid().nullable().optional(),
});

const eventFieldsSchema = z.object({
  name: z.string().trim().min(1).max(120),
  location: z.string().trim().max(120).default(""),
  startDate: dateString,
  endDate: dateString.nullable().optional(),
  notes: z.string().trim().max(1000).default(""),
});

export const createEventSchema = eventFieldsSchema
  .extend({
    startNow: z.boolean().default(false),
  })
  .refine(
    (data) => {
      if (!data.endDate) return true;
      return new Date(data.endDate) >= new Date(data.startDate);
    },
    {
      message: "End date must be on or after start date",
      path: ["endDate"],
    }
  );

export const updateEventSchema = eventFieldsSchema
  .partial()
  .extend({
    status: z.enum(["planned", "active", "closed"]).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "No fields to update",
  })
  .refine(
    (data) => {
      if (!data.startDate || !data.endDate) return true;
      return new Date(data.endDate) >= new Date(data.startDate);
    },
    {
      message: "End date must be on or after start date",
      path: ["endDate"],
    }
  );

export type CreateOrderInput = z.infer<typeof createOrderSchema>;
export type MenuItemInput = z.infer<typeof menuItemSchema>;
export type ExpenseInput = z.infer<typeof expenseSchema>;

export const pettyCashSchema = z.object({
  amount: z
    .number()
    .positive()
    .max(100000)
    .refine((v) => Math.round(v * 100) / 100 === v, "At most 2 decimals"),
  note: z.string().trim().min(1).max(200),
});

export const freebieSchema = z.object({
  sizeId: z.string().uuid(),
  quantity: z.number().int().min(1).max(99),
  recipient: z.string().trim().min(1).max(120),
});
