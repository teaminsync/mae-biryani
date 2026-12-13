export const EXPENSE_TYPE_VALUES = [
  "ingredients",
  "stall_fee",
  "staff",
  "transport",
  "packaging",
  "capital",
  "other",
] as const;

export type ExpenseTypeValue = (typeof EXPENSE_TYPE_VALUES)[number];

export const EXPENSE_LABELS: Record<ExpenseTypeValue, string> = {
  ingredients: "Ingredients",
  stall_fee: "Stall fee",
  staff: "Staff",
  transport: "Transport",
  packaging: "Packaging",
  capital: "Capital",
  other: "Other",
};
