"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useToast } from "@/components/ToastProvider";
import { Spinner } from "@/components/ui";
import { apiGet, apiSend } from "@/lib/fetcher";
import { formatINR } from "@/lib/utils";
import type { MenuItem } from "@/lib/types";

type QuickAddSheetProps = {
  event: { id: string; name: string };
  initialTab?: "petty" | "freebie";
  onClose: () => void;
};

export function QuickAddSheet({ event, initialTab = "petty", onClose }: QuickAddSheetProps) {
  const [tab, setTab] = useState<"petty" | "freebie">(initialTab);
  const [saving, setSaving] = useState(false);
  const qc = useQueryClient();
  const toast = useToast();

  // Petty cash state
  const [pAmount, setPAmount] = useState("");
  const [pNote, setPNote] = useState("");

  // Freebie state
  const [sizeId, setSizeId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [recipient, setRecipient] = useState("");

  const { data: menuData } = useQuery({
    queryKey: ["menu", "active"],
    queryFn: () => apiGet<{ items: MenuItem[] }>("/api/menu?activeOnly=true"),
  });

  const menuItems = menuData?.items ?? [];

  async function handlePettyCashSubmit() {
    const amount = parseFloat(pAmount);
    if (Number.isNaN(amount) || amount <= 0 || !pNote.trim()) {
      toast.error("Enter a valid amount and note.");
      return;
    }

    setSaving(true);
    try {
      await apiSend("/api/petty-cash", "POST", { amount, note: pNote.trim() });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["petty-cash"] }),
        qc.invalidateQueries({ queryKey: ["dashboard"] }),
        qc.invalidateQueries({ queryKey: ["events"] }),
      ]);
      toast.success("Petty cash recorded");
      setPAmount("");
      setPNote("");
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save.");
    } finally {
      setSaving(false);
    }
  }

  async function handleFreebieSubmit() {
    const qtyNum = Number(quantity);
    if (!sizeId || quantity.trim() === "" || !Number.isInteger(qtyNum) || qtyNum < 1 || qtyNum > 99 || !recipient.trim()) {
      toast.error("Choose an item, quantity and recipient.");
      return;
    }

    setSaving(true);
    try {
      await apiSend("/api/freebies", "POST", { sizeId, quantity: qtyNum, recipient: recipient.trim() });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["freebies"] }),
        qc.invalidateQueries({ queryKey: ["dashboard"] }),
        qc.invalidateQueries({ queryKey: ["events"] }),
      ]);
      toast.success("Freebie recorded");
      setSizeId("");
      setQuantity("1");
      setRecipient("");
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save.");
    } finally {
      setSaving(false);
    }
  }

  const pettyCashEnabled = pAmount.trim() !== "" && parseFloat(pAmount) > 0 && pNote.trim() !== "";
  const qtyNum = Number(quantity);
  const freebieEnabled = sizeId !== "" && quantity.trim() !== "" && Number.isInteger(qtyNum) && qtyNum >= 1 && qtyNum <= 99 && recipient.trim() !== "";

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center">
      <div
        className="relative max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white sm:rounded-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-add-title"
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-black/10 bg-white p-4">
          <div>
            <h2 id="quick-add-title" className="text-lg font-bold">
              Quick add
            </h2>
            <p className="text-xs text-ink/50">{event.name}</p>
          </div>
          <button
            onClick={onClose}
            className="rounded-full p-1 text-ink/40 hover:bg-black/5 hover:text-ink"
            aria-label="Close"
          >
            <X size={20} />
          </button>
        </div>

        {/* Tab selector */}
        <div className="border-b border-black/10 bg-black/[0.02] p-2">
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => setTab("petty")}
              className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
                tab === "petty"
                  ? "bg-white shadow-sm"
                  : "text-ink/60 hover:text-ink"
              }`}
            >
              Petty cash
            </button>
            <button
              onClick={() => setTab("freebie")}
              className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
                tab === "freebie"
                  ? "bg-white shadow-sm"
                  : "text-ink/60 hover:text-ink"
              }`}
            >
              Freebie
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="p-4">
          {tab === "petty" ? (
            <div className="space-y-3">
              <div>
                <label className="label">Amount</label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  value={pAmount}
                  onChange={(e) => setPAmount(e.target.value)}
                  placeholder="e.g. 50"
                  className="input nums"
                  disabled={saving}
                />
              </div>
              <div>
                <label className="label">To whom / for what</label>
                <input
                  type="text"
                  value={pNote}
                  onChange={(e) => setPNote(e.target.value)}
                  placeholder="e.g. Food for helper"
                  className="input"
                  disabled={saving}
                />
              </div>
              <button
                onClick={handlePettyCashSubmit}
                disabled={!pettyCashEnabled || saving}
                className="btn-primary w-full py-3"
              >
                {saving ? <Spinner className="text-white" /> : "Record petty cash"}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="label">Item</label>
                <select
                  value={sizeId}
                  onChange={(e) => setSizeId(e.target.value)}
                  className="input"
                  disabled={saving}
                >
                  <option value="" disabled>
                    Choose item
                  </option>
                  {menuItems.flatMap((item) =>
                    item.sizes.map((size) => (
                      <option key={size.id} value={size.id}>
                        {item.name} ({size.label}) - {formatINR(size.price)}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label className="label">Quantity</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="input nums"
                  disabled={saving}
                />
              </div>
              <div>
                <label className="label">Given to</label>
                <input
                  type="text"
                  value={recipient}
                  onChange={(e) => setRecipient(e.target.value)}
                  placeholder="e.g. Event head - Rahul"
                  className="input"
                  disabled={saving}
                />
              </div>
              <p className="text-xs text-ink/40">
                Freebies are tracked separately. They are not counted in sales or net.
              </p>
              <button
                onClick={handleFreebieSubmit}
                disabled={!freebieEnabled || saving}
                className="btn-primary w-full py-3"
              >
                {saving ? <Spinner className="text-white" /> : "Record freebie"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
