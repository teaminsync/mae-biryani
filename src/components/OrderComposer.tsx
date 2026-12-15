"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, Minus, X, Search, Star } from "lucide-react";
import { CenteredSpinner, ErrorState, Spinner } from "@/components/ui";
import { apiGet } from "@/lib/fetcher";
import { formatINR, cn } from "@/lib/utils";
import { PHONE_REGEX } from "@/lib/validators";
import { PAYMENT_METHOD_VALUES, PAYMENT_LABELS, type PaymentMethodValue } from "@/lib/payment-types";
import {
  type CartLine,
  type MenuItem,
  type OrderType,
  type PayloadItem,
  lineName,
} from "@/lib/types";

export type ComposerSubmit = {
  items: PayloadItem[];
  orderType: OrderType;
  customerName: string | null;
  customerPhone: string | null;
  paymentMethod: PaymentMethodValue | null;
};

/**
 * Tap-to-order menu grid + cart + pinned footer.
 */
export function OrderComposer({
  submitLabel,
  onSubmit,
  showOrderType = false,
  initialOrderType = "walk_in",
  resetOrderTypeOnSuccess = false,
  emptyHint = "Tap items to add",
  optimistic = false,
}: {
  submitLabel: string;
  onSubmit: (payload: ComposerSubmit) => Promise<void>;
  showOrderType?: boolean;
  initialOrderType?: OrderType;
  resetOrderTypeOnSuccess?: boolean;
  emptyHint?: string;
  optimistic?: boolean;
}) {
  const menuQuery = useQuery({
    queryKey: ["menu", "active"],
    queryFn: () => apiGet<{ items: MenuItem[] }>("/api/menu?activeOnly=true"),
  });

  const popularQuery = useQuery({
    queryKey: ["menu", "popular"],
    queryFn: () => apiGet<{ items: MenuItem[] }>("/api/menu/popular?limit=6"),
  });
  const popularItems = popularQuery.data?.items ?? [];

  const items = menuQuery.data?.items ?? [];
  const categories = useMemo(() => {
    const set = new Set(items.map((i) => i.category));
    return ["All", ...Array.from(set)];
  }, [items]);

  const [activeCat, setActiveCat] = useState("All");
  const [query, setQuery] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [orderType, setOrderType] = useState<OrderType>(initialOrderType);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodValue | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const q = query.trim().toLowerCase();
  const visibleItems = q
    ? items.filter((i) => i.name.toLowerCase().includes(q))
    : activeCat === "All"
      ? items
      : items.filter((i) => i.category === activeCat);

  const total = cart.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
  const itemCount = cart.reduce((s, l) => s + l.quantity, 0);

  function addToCart(item: MenuItem, sizeId: string, sizeLabel: string, price: number) {
    const key = sizeId;

    setCart((prev) => {
      const idx = prev.findIndex((l) => l.key === key);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
        return next;
      }
      return [
        ...prev,
        {
          key,
          sizeId,
          menuItemId: item.id,
          baseName: item.name,
          sizeLabel,
          unitPrice: price,
          quantity: 1,
        },
      ];
    });
    setSaveError(null);
  }

  function changeQty(key: string, delta: number) {
    setCart((prev) =>
      prev
        .map((l) => (l.key === key ? { ...l, quantity: l.quantity + delta } : l))
        .filter((l) => l.quantity > 0)
    );
  }

  function removeLine(key: string) {
    setCart((prev) => prev.filter((l) => l.key !== key));
  }

  function buildPayload(): ComposerSubmit {
    return {
      orderType,
      customerName: orderType === "pre_order" ? customerName.trim() || null : null,
      customerPhone:
        orderType === "pre_order" ? customerPhone.trim() || null : null,
      paymentMethod,
      items: cart.map((l) => ({
        sizeId: l.sizeId,
        quantity: l.quantity,
      })),
    };
  }

  function resetForm() {
    setCart([]);
    setCustomerName("");
    setCustomerPhone("");
    setPaymentMethod(null);
    setSaveError(null);
    if (resetOrderTypeOnSuccess) setOrderType("walk_in");
  }

  async function submit() {
    if (cart.length === 0) return;
    const payload = buildPayload();

    if (optimistic) {
      resetForm();
      void onSubmit(payload).catch(() => {
        /* caller surfaces the error + retry */
      });
      return;
    }

    setSaving(true);
    setSaveError(null);
    try {
      await onSubmit(payload);
      resetForm();
    } catch (e) {
      setSaveError(
        e instanceof Error ? e.message : "Couldn't save — check connection."
      );
    } finally {
      setSaving(false);
    }
  }

  // Client-side validation for pre-order (matches server)
  const isPreOrderValid =
    orderType !== "pre_order" ||
    (customerName.trim() !== "" &&
      customerPhone.trim() !== "" &&
      PHONE_REGEX.test(customerPhone.trim()));

  return (
    <>
      {menuQuery.isLoading ? (
        <CenteredSpinner label="Loading menu…" />
      ) : menuQuery.isError ? (
        <ErrorState
          message="Couldn't load the menu."
          onRetry={() => menuQuery.refetch()}
        />
      ) : (
        <>
          {/* Search */}
          <div className="relative mb-3">
            <Search
              size={18}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/40"
            />
            <input
              type="text"
              inputMode="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search item…"
              className="input !py-2.5 pl-10 pr-10"
              aria-label="Search menu items"
            />
            {query && (
              <button
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-ink/40 hover:bg-black/5 hover:text-ink"
              >
                <X size={18} />
              </button>
            )}
          </div>

          {/* Category chips — hidden while searching */}
          {!q && (
            <div className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1">
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setActiveCat(cat)}
                  className={cn(
                    "whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium transition",
                    activeCat === cat
                      ? "bg-brand text-white"
                      : "bg-white text-ink/70 border border-black/10"
                  )}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}

          {/* Popular quick-add */}
          {!q && activeCat === "All" && popularItems.length > 0 && (
            <div className="mb-4">
              <p className="mb-2 flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-ink/40">
                <Star size={13} className="text-brand" /> Popular
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {popularItems.map((item) => (
                  <MenuButton
                    key={`pop-${item.id}`}
                    item={item}
                    onAdd={addToCart}
                  />
                ))}
              </div>
              <div className="mt-4 mb-1 h-px bg-black/5" />
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {visibleItems.map((item) => (
              <MenuButton key={item.id} item={item} onAdd={addToCart} />
            ))}
          </div>
          {visibleItems.length === 0 && (
            <p className="py-10 text-center text-sm text-ink/50">
              {q ? `No items match "${query.trim()}".` : "No items in this category."}
            </p>
          )}
        </>
      )}

      <ComposerFooter
        cart={cart}
        total={total}
        itemCount={itemCount}
        submitLabel={submitLabel}
        emptyHint={emptyHint}
        showOrderType={showOrderType}
        orderType={orderType}
        setOrderType={setOrderType}
        customerName={customerName}
        setCustomerName={setCustomerName}
        customerPhone={customerPhone}
        setCustomerPhone={setCustomerPhone}
        paymentMethod={paymentMethod}
        setPaymentMethod={setPaymentMethod}
        isPreOrderValid={isPreOrderValid}
        onQty={changeQty}
        onRemove={removeLine}
        onSubmit={submit}
        saving={saving}
        saveError={saveError}
      />
    </>
  );
}

function MenuButton({
  item,
  onAdd,
}: {
  item: MenuItem;
  onAdd: (item: MenuItem, sizeId: string, sizeLabel: string, price: number) => void;
}) {
  const hasMult = item.sizes.length > 1;

  return (
    <div className="card flex flex-col overflow-hidden">
      <div className="flex-1 px-3 pt-3">
        <p className="text-sm font-semibold leading-tight">{item.name}</p>
      </div>
      {hasMult ? (
        <div className={cn(
          "mt-2 grid gap-px bg-black/5",
          item.sizes.length === 2 ? "grid-cols-2" : "grid-cols-1"
        )}>
          {item.sizes.map((size) => (
            <button
              key={size.id}
              onClick={() => onAdd(item, size.id, size.label, size.price)}
              className="bg-white px-2 py-3 text-center active:bg-brand/5"
            >
              <span className="block text-[11px] uppercase text-ink/40">
                {size.label}
              </span>
              <span className="nums text-sm font-bold text-brand">
                {formatINR(size.price)}
              </span>
            </button>
          ))}
        </div>
      ) : (
        <button
          onClick={() => onAdd(item, item.sizes[0].id, item.sizes[0].label, item.sizes[0].price)}
          className="mt-2 bg-white px-3 py-3 text-center active:bg-brand/5"
        >
          <span className="nums text-base font-bold text-brand">
            {formatINR(item.sizes[0].price)}
          </span>
        </button>
      )}
    </div>
  );
}

function ComposerFooter({
  cart,
  total,
  itemCount,
  submitLabel,
  emptyHint,
  showOrderType,
  orderType,
  setOrderType,
  customerName,
  setCustomerName,
  customerPhone,
  setCustomerPhone,
  paymentMethod,
  setPaymentMethod,
  isPreOrderValid,
  onQty,
  onRemove,
  onSubmit,
  saving,
  saveError,
}: {
  cart: CartLine[];
  total: number;
  itemCount: number;
  submitLabel: string;
  emptyHint: string;
  showOrderType: boolean;
  orderType: OrderType;
  setOrderType: (t: OrderType) => void;
  customerName: string;
  setCustomerName: (s: string) => void;
  customerPhone: string;
  setCustomerPhone: (s: string) => void;
  paymentMethod: PaymentMethodValue | null;
  setPaymentMethod: (p: PaymentMethodValue | null) => void;
  isPreOrderValid: boolean;
  onQty: (key: string, delta: number) => void;
  onRemove: (key: string) => void;
  onSubmit: () => void;
  saving: boolean;
  saveError: string | null;
}) {
  const [expanded, setExpanded] = useState(true);

  const saveEnabled =
    cart.length > 0 &&
    isPreOrderValid &&
    (!showOrderType || paymentMethod !== null);

  return (
    <div className="fixed inset-x-0 bottom-[64px] z-30 mx-auto max-w-2xl md:max-w-3xl lg:max-w-5xl">
      <div className="mx-2 rounded-t-2xl border border-black/10 bg-white shadow-pinned">
        {cart.length > 0 && expanded && (
          <div className="max-h-[35vh] divide-y divide-black/5 overflow-y-auto px-3 py-1">
            {cart.map((line) => (
              <div key={line.key} className="flex items-center gap-2 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {lineName(line)}
                  </p>
                  <p className="nums text-xs text-ink/50">
                    {formatINR(line.unitPrice)} each
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => onQty(line.key, -1)}
                    className="btn-ghost h-8 w-8 !p-0"
                    aria-label="Decrease"
                  >
                    <Minus size={16} />
                  </button>
                  <span className="nums w-6 text-center text-sm font-bold">
                    {line.quantity}
                  </span>
                  <button
                    onClick={() => onQty(line.key, 1)}
                    className="btn-ghost h-8 w-8 !p-0"
                    aria-label="Increase"
                  >
                    <Plus size={16} />
                  </button>
                  <button
                    onClick={() => onRemove(line.key)}
                    className="ml-1 text-ink/30 hover:text-money-negative"
                    aria-label="Remove"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {saveError && (
          <div className="flex items-center justify-between gap-2 border-t border-money-negative/20 bg-money-negative/5 px-3 py-2">
            <p className="text-xs font-medium text-money-negative">{saveError}</p>
            <button
              onClick={onSubmit}
              className="rounded-lg bg-money-negative px-3 py-1 text-xs font-semibold text-white"
            >
              Retry
            </button>
          </div>
        )}

        <div className="border-t border-black/5 p-3">
          {(showOrderType || cart.length > 0) && (
            <div className="mb-2 flex items-center justify-between">
              {showOrderType ? (
                <div className="flex rounded-xl bg-black/5 p-0.5 text-sm">
                  {(["walk_in", "pre_order"] as OrderType[]).map((t) => (
                    <button
                      key={t}
                      onClick={() => setOrderType(t)}
                      className={cn(
                        "rounded-lg px-3 py-1.5 font-medium transition",
                        orderType === t ? "bg-white shadow-sm" : "text-ink/50"
                      )}
                    >
                      {t === "walk_in" ? "Walk-in" : "Pre-order"}
                    </button>
                  ))}
                </div>
              ) : (
                <span />
              )}
              {cart.length > 0 && (
                <button
                  onClick={() => setExpanded((v) => !v)}
                  className="text-xs text-ink/40"
                >
                  {expanded ? "Hide items" : `Show ${itemCount} items`}
                </button>
              )}
            </div>
          )}

          {/* Customer (pre-order) capture */}
          {showOrderType && orderType === "pre_order" && (
            <div className="mb-2 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Customer name"
                  className="input !py-2 text-sm"
                  aria-label="Customer name"
                />
                <input
                  type="tel"
                  inputMode="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="Phone number"
                  className="input nums !py-2 text-sm"
                  aria-label="Customer phone number"
                />
              </div>
              {cart.length > 0 && !isPreOrderValid && (
                <p className="text-xs text-ink/40">
                  Enter name and phone for a pre-order.
                </p>
              )}
            </div>
          )}

          {/* Payment method (when showOrderType is true) */}
          {showOrderType && (
            <div className="mb-2">
              <p className="label text-xs mb-1">Payment</p>
              <div className="grid grid-cols-2 gap-2">
                {PAYMENT_METHOD_VALUES.map((method) => (
                  <button
                    key={method}
                    onClick={() => setPaymentMethod(method)}
                    aria-pressed={paymentMethod === method}
                    className={cn(
                      "rounded-lg px-4 py-3 text-sm font-medium transition",
                      paymentMethod === method
                        ? "bg-brand text-white"
                        : "border border-black/10 bg-white text-ink hover:border-brand/40"
                    )}
                  >
                    {PAYMENT_LABELS[method]}
                  </button>
                ))}
              </div>
              {cart.length > 0 && paymentMethod === null && (
                <p className="mt-1 text-xs text-ink/40">
                  Choose Cash or UPI to save.
                </p>
              )}
            </div>
          )}

          <div className="flex items-center gap-3">
            <div className="flex-1">
              <p className="text-xs text-ink/50">
                {cart.length === 0
                  ? emptyHint
                  : `${itemCount} item${itemCount > 1 ? "s" : ""}`}
              </p>
              <p className="nums text-2xl font-extrabold">{formatINR(total)}</p>
            </div>
            <button
              onClick={onSubmit}
              disabled={!saveEnabled || saving}
              className="btn-primary min-h-[56px] flex-1 px-6 text-lg"
            >
              {saving ? <Spinner className="text-white" /> : submitLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
