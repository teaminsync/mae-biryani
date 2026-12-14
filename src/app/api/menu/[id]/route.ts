import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireOwner } from "@/lib/api-auth";
import { menuItemUpdateSchema } from "@/lib/validators";
import { serializeMenuItem } from "@/lib/serialize";
import { toErrorResponse } from "@/lib/api-errors";

export const dynamic = "force-dynamic";

// PATCH /api/menu/:id  — update a menu item (owner only).
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireOwner();
  if (auth instanceof NextResponse) return auth;

  const { id } = await params;

  const body = await req.json().catch(() => null);
  const parsed = menuItemUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  try {
    const item = await prisma.$transaction(async (tx) => {
      // Update the menu item itself
      const updateData: {
        name?: string;
        category?: string;
        isActive?: boolean;
      } = {};
      if (parsed.data.name !== undefined) updateData.name = parsed.data.name;
      if (parsed.data.category !== undefined)
        updateData.category = parsed.data.category;
      if (parsed.data.isActive !== undefined)
        updateData.isActive = parsed.data.isActive;

      await tx.menuItem.update({
        where: { id },
        data: updateData,
      });

      // If sizes are provided, replace-set them
      if (parsed.data.sizes !== undefined) {
        const existing = await tx.menuItemSize.findMany({
          where: { menuItemId: id },
          select: { id: true },
        });
        const existingIds = new Set(existing.map((s) => s.id));
        const incomingIds = new Set(
          parsed.data.sizes.map((s) => s.id).filter((id): id is string => !!id)
        );

        // Delete sizes not in the incoming payload
        const toDelete = [...existingIds].filter((id) => !incomingIds.has(id));
        if (toDelete.length > 0) {
          await tx.menuItemSize.deleteMany({
            where: { id: { in: toDelete } },
          });
        }

        // Update or create each size
        for (let i = 0; i < parsed.data.sizes.length; i++) {
          const s = parsed.data.sizes[i];
          if (s.id && existingIds.has(s.id)) {
            // Update
            await tx.menuItemSize.update({
              where: { id: s.id },
              data: {
                label: s.label,
                price: s.price,
                sortOrder: i,
              },
            });
          } else {
            // Create
            await tx.menuItemSize.create({
              data: {
                menuItemId: id,
                label: s.label,
                price: s.price,
                sortOrder: i,
              },
            });
          }
        }
      }

      return tx.menuItem.findUniqueOrThrow({
        where: { id },
        include: { sizes: true },
      });
    });

    return NextResponse.json({ item: serializeMenuItem(item) });
  } catch (e) {
    return toErrorResponse(e);
  }
}

// DELETE /api/menu/:id  — hard delete a menu item (owner only).
// Order lines keep the item_name and unit_price; menu_item_id becomes NULL.
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireOwner();
  if (auth instanceof NextResponse) return auth;

  const { id } = await params;

  try {
    const result = await prisma.$transaction(async (tx) => {
      // Count order_items referencing this menu item
      const count = await tx.orderItem.count({
        where: { menuItemId: id },
      });

      // Delete the menu item (sizes cascade, order_items.menu_item_id becomes NULL via FK)
      await tx.menuItem.delete({ where: { id } });

      return { orderLinesKept: count };
    });

    return NextResponse.json({ ok: true, orderLinesKept: result.orderLinesKept });
  } catch (e) {
    return toErrorResponse(e);
  }
}
