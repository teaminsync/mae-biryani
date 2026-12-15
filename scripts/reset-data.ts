/**
 * One-off: wipe transactional data (orders, expenses, events, petty cash, freebies, daily summaries) so the
 * business starts clean at go-live. KEEPS users and menu items.
 *
 * Guarded — you must pass CONFIRM_RESET=yes. Run against the target DB via
 * DATABASE_URL, e.g.:
 *   $env:CONFIRM_RESET="yes"; npx tsx scripts/reset-data.ts
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  if (process.env.CONFIRM_RESET !== "yes") {
    console.error("Refusing to run. Set CONFIRM_RESET=yes to wipe transactional data.");
    process.exit(1);
  }
  // Children first (order items reference orders, freebies and petty cash reference events).
  const [freebies, petty, items, orders, expenses, summaries, events] = await prisma.$transaction([
    prisma.freebieEntry.deleteMany({}),
    prisma.pettyCashEntry.deleteMany({}),
    prisma.orderItem.deleteMany({}),
    prisma.order.deleteMany({}),
    prisma.expense.deleteMany({}),
    prisma.dailySummary.deleteMany({}),
    prisma.event.deleteMany({}),
  ]);
  console.log(
    `Deleted → ${freebies.count} freebie entries, ${petty.count} petty cash entries, ${items.count} order items, ${orders.count} orders, ` +
      `${expenses.count} expenses, ${summaries.count} daily summaries, ${events.count} events.`
  );
  console.log("Kept → users, menu items.");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
