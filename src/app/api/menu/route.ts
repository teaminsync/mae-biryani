import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, requireOwner } from "@/lib/api-auth";
import { menuItemSchema } from "@/lib/validators";
import { serializeMenuItem } from "@/lib/serialize";
import { toErrorResponse } from "@/lib/api-errors";

export const dynamic = "force-dynamic";

// GET /api/menu?activeOnly=true  — list menu items (any logged-in user).
export async function GET(req: NextRequest) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;

  const activeOnly = req.nextUrl.searchParams.get("activeOnly") === "true";

  const where = activeOnly ? { isActive: true } : undefined;

  const items = await prisma.menuItem.findMany({
    where,
    include: { sizes: true },
    orderBy: [{ category: "asc" }, { name: "asc" }],
  });

  // When activeOnly, also require at least one size
  const filtered = activeOnly
    ? items.filter((i) => i.sizes.length > 0)
    : items;

  return NextResponse.json({ items: filtered.map(serializeMenuItem) });
}

// POST /api/menu  — create a menu item (owner only).
export async function POST(req: NextRequest) {
  const auth = await requireOwner();
  if (auth instanceof NextResponse) return auth;

  const body = await req.json().catch(() => null);
  const parsed = menuItemSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  try {
    const item = await prisma.$transaction(async (tx) => {
      const created = await tx.menuItem.create({
        data: {
          name: parsed.data.name,
          category: parsed.data.category,
          isActive: parsed.data.isActive,
        },
      });

      await tx.menuItemSize.createMany({
        data: parsed.data.sizes.map((s, idx) => ({
          menuItemId: created.id,
          label: s.label,
          price: s.price,
          sortOrder: idx,
        })),
      });

      return tx.menuItem.findUniqueOrThrow({
        where: { id: created.id },
        include: { sizes: true },
      });
    });

    return NextResponse.json({ item: serializeMenuItem(item) }, { status: 201 });
  } catch (e) {
    return toErrorResponse(e);
  }
}
