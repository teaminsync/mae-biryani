"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Pencil, X, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import {
  CenteredSpinner,
  EmptyState,
  ErrorState,
  Spinner,
} from "@/components/ui";
import { useToast } from "@/components/ToastProvider";
import { apiGet, apiSend } from "@/lib/fetcher";
import { formatINR, cn } from "@/lib/utils";
import type { MenuItem } from "@/lib/types";

type SizeRow = {
  id?: string;
  label: string;
  price: string;
};

type Draft = {
  id?: string;
  name: string;
  category: string;
  isActive: boolean;
  sizes: SizeRow[];
};

const EMPTY_DRAFT: Draft = {
  name: "",
  category: "",
  isActive: true,
  sizes: [],
};

export default function MenuPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["menu", "all"],
    queryFn: () => apiGet<{ items: MenuItem[] }>("/api/menu"),
  });

  const [draft, setDraft] = useState<Draft | null>(null);

  const forbidden = error instanceof Error && /owner/i.test(error.message);

  const grouped = useMemo(() => {
    const map = new Map<string, MenuItem[]>();
    for (const item of data?.items ?? []) {
      const arr = map.get(item.category) ?? [];
      arr.push(item);
      map.set(item.category, arr);
    }
    return [...map.entries()];
  }, [data]);

  const categories = useMemo(
    () => Array.from(new Set((data?.items ?? []).map((i) => i.category))),
    [data]
  );

  async function toggleActive(item: MenuItem) {
    try {
      await apiSend(`/api/menu/${item.id}`, "PATCH", {
        isActive: !item.isActive,
      });
      await qc.invalidateQueries({ queryKey: ["menu"] });
      toast.success(item.isActive ? "Item hidden" : "Item shown");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't update.");
    }
  }

  if (forbidden) {
    return (
      <AppShell title="Menu">
        <EmptyState
          title="Owner access only"
          hint="Only the owner can edit the menu."
        />
      </AppShell>
    );
  }

  return (
    <AppShell
      title="Menu"
      right={
        <button
          onClick={() => setDraft({ ...EMPTY_DRAFT })}
          className="btn-primary px-3 py-2 text-sm"
        >
          <Plus size={16} /> Add
        </button>
      }
    >
      {isLoading ? (
        <CenteredSpinner label="Loading menu…" />
      ) : isError ? (
        <ErrorState message="Couldn't load the menu." onRetry={() => refetch()} />
      ) : grouped.length === 0 ? (
        <EmptyState title="No menu items." hint="Add your first item." />
      ) : (
        <div className="space-y-5">
          {grouped.map(([category, items]) => (
            <section key={category}>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink/40">
                {category}
              </h2>
              <div className="space-y-2">
                {items.map((item) => (
                  <div
                    key={item.id}
                    className={cn(
                      "card flex items-center justify-between gap-3 p-3",
                      !item.isActive && "opacity-60"
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">
                        {item.name}
                      </p>
                      <p className="text-xs text-ink/50">
                        {item.sizes.map((s) => `${s.label} ${formatINR(s.price)}`).join(" · ")}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => toggleActive(item)}
                        className={cn(
                          "rounded-full px-2.5 py-1 text-[11px] font-semibold",
                          item.isActive
                            ? "bg-money-positive/10 text-money-positive"
                            : "bg-black/5 text-ink/50"
                        )}
                      >
                        {item.isActive ? "Active" : "Hidden"}
                      </button>
                      <button
                        onClick={() =>
                          setDraft({
                            id: item.id,
                            name: item.name,
                            category: item.category,
                            isActive: item.isActive,
                            sizes: item.sizes.map((s) => ({
                              id: s.id,
                              label: s.label,
                              price: String(s.price),
                            })),
                          })
                        }
                        className="text-ink/40 hover:text-brand"
                        aria-label="Edit item"
                      >
                        <Pencil size={17} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {draft && (
        <MenuEditor
          draft={draft}
          categories={categories}
          onClose={() => setDraft(null)}
          onSaved={async () => {
            setDraft(null);
            await qc.invalidateQueries({ queryKey: ["menu"] });
          }}
        />
      )}
    </AppShell>
  );
}

function MenuEditor({
  draft,
  categories,
  onClose,
  onSaved,
}: {
  draft: Draft;
  categories: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [form, setForm] = useState<Draft>(draft);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  function addSize() {
    setForm({ ...form, sizes: [...form.sizes, { label: "", price: "" }] });
  }

  function removeSize(idx: number) {
    setForm({ ...form, sizes: form.sizes.filter((_, i) => i !== idx) });
  }

  function updateSize(idx: number, field: "label" | "price", value: string) {
    const updated = [...form.sizes];
    updated[idx] = { ...updated[idx], [field]: value };
    setForm({ ...form, sizes: updated });
  }

  function addStandardSizes() {
    setForm({
      ...form,
      sizes: [
        { label: "500 ml", price: "" },
        { label: "750 ml", price: "" },
        { label: "1000 ml", price: "" },
      ],
    });
  }

  async function save() {
    if (!form.name.trim() || !form.category.trim()) {
      setErr("Name and category are required.");
      return;
    }
    if (form.sizes.length === 0) {
      setErr("At least one size is required.");
      return;
    }
    for (const s of form.sizes) {
      if (!s.label.trim() || !s.price || Number(s.price) <= 0) {
        setErr("Each size needs a label and a price greater than zero.");
        return;
      }
    }
    // Check unique labels
    const labels = form.sizes.map((s) => s.label.trim().toLowerCase());
    if (new Set(labels).size !== labels.length) {
      setErr("Size labels must be unique.");
      return;
    }

    setSaving(true);
    setErr(null);
    const payload = {
      name: form.name.trim(),
      category: form.category.trim(),
      isActive: form.isActive,
      sizes: form.sizes.map((s) => ({
        ...(s.id ? { id: s.id } : {}),
        label: s.label.trim(),
        price: Number(s.price),
      })),
    };
    try {
      if (form.id) {
        await apiSend(`/api/menu/${form.id}`, "PATCH", payload);
        toast.success("Item updated");
      } else {
        await apiSend("/api/menu", "POST", payload);
        toast.success("Item added");
      }
      onSaved();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't save.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteItem() {
    if (!form.id) return;

    setDeleting(true);
    try {
      const res = await apiSend<{ ok: boolean; orderLinesKept: number }>(
        `/api/menu/${form.id}`,
        "DELETE"
      );
      if (res.orderLinesKept > 0) {
        toast.success(
          `Item deleted. ${res.orderLinesKept} past order line${res.orderLinesKept > 1 ? "s" : ""} kept its name and price.`
        );
      } else {
        toast.success("Item deleted");
      }
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't delete.");
    } finally {
      setDeleting(false);
      setConfirmingDelete(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center">
      <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-t-2xl bg-white p-5 sm:rounded-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">
            {form.id ? "Edit item" : "Add item"}
          </h2>
          <button onClick={onClose} aria-label="Close" className="text-ink/40">
            <X size={22} />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="label">Name</label>
            <input
              className="input"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div>
            <label className="label">Category</label>
            <input
              className="input"
              list="menu-categories"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
            />
            <datalist id="menu-categories">
              {categories.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="label !mb-0">Sizes</label>
              <button
                type="button"
                onClick={addSize}
                className="text-xs font-medium text-brand"
              >
                <Plus size={14} className="inline" /> Add size
              </button>
            </div>

            {form.sizes.length === 0 ? (
              <button
                type="button"
                onClick={addStandardSizes}
                className="w-full rounded-lg border border-black/10 bg-black/[0.02] px-3 py-2 text-sm text-ink/60 hover:bg-black/5"
              >
                Add standard sizes (500 / 750 / 1000 ml)
              </button>
            ) : (
              <div className="space-y-2">
                {form.sizes.map((size, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      className="input flex-1 text-sm"
                      placeholder="Label (e.g. 500 ml)"
                      value={size.label}
                      onChange={(e) => updateSize(idx, "label", e.target.value)}
                    />
                    <input
                      className="input nums w-24 text-sm"
                      type="number"
                      inputMode="decimal"
                      placeholder="Price"
                      value={size.price}
                      onChange={(e) => updateSize(idx, "price", e.target.value)}
                    />
                    <button
                      type="button"
                      onClick={() => removeSize(idx)}
                      className="text-ink/30 hover:text-money-negative"
                      aria-label="Remove size"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-5 w-5 accent-brand"
              checked={form.isActive}
              onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
            />
            Show on order screen (active)
          </label>

          {err && (
            <p className="text-sm font-medium text-money-negative">{err}</p>
          )}

          <div className="flex gap-2 pt-1">
            <button onClick={onClose} className="btn-ghost flex-1 py-3">
              Cancel
            </button>
            <button
              onClick={save}
              className="btn-primary flex-1 py-3"
              disabled={saving}
            >
              {saving ? <Spinner className="text-white" /> : "Save"}
            </button>
          </div>

          {form.id && (
            <div className="mt-4 border-t border-black/10 pt-4">
              {!confirmingDelete ? (
                <button
                  onClick={() => setConfirmingDelete(true)}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-money-negative/30 py-2 text-sm font-medium text-money-negative hover:bg-money-negative/5"
                >
                  <Trash2 size={16} /> Delete item
                </button>
              ) : (
                <div className="space-y-2">
                  <p className="text-sm text-ink/60">
                    Delete &quot;{form.name}&quot; permanently? Past orders keep its name and
                    price. To take it off the order screen for now, use Hide instead.
                  </p>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setConfirmingDelete(false)}
                      className="btn-ghost flex-1 py-2 text-sm"
                      disabled={deleting}
                    >
                      Keep
                    </button>
                    <button
                      onClick={deleteItem}
                      className="flex-1 rounded-lg bg-money-negative py-2 text-sm font-semibold text-white"
                      disabled={deleting}
                    >
                      {deleting ? <Spinner className="text-white" /> : "Delete"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
