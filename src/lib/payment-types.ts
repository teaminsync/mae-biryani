export const PAYMENT_METHOD_VALUES = ["cash", "upi"] as const;

export type PaymentMethodValue = (typeof PAYMENT_METHOD_VALUES)[number];

export const PAYMENT_LABELS: Record<PaymentMethodValue, string> = {
  cash: "Cash",
  upi: "UPI",
};
