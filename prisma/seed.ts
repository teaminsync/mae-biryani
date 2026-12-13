/**
 * Seed script — creates the owner account and placeholder menu items.
 *
 * Run with:  npm run db:seed   (after DATABASE_URL points at a real DB and
 * migrations have been applied).
 *
 * Owner credentials are read from SEED_OWNER_EMAIL, SEED_OWNER_PASSWORD,
 * SEED_OWNER_NAME env vars; throws if any is missing or blank.
 */
import { PrismaClient, Role } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

function requireEnv(key: string): string {
  const val = process.env[key];
  if (!val || !val.trim()) {
    throw new Error(`${key} is missing or empty. Set it in .env before seeding.`);
  }
  return val.trim();
}

async function main() {
  const email = requireEnv("SEED_OWNER_EMAIL").toLowerCase();
  const password = requireEnv("SEED_OWNER_PASSWORD");
  const name = requireEnv("SEED_OWNER_NAME");

  const passwordHash = await bcrypt.hash(password, 10);
  await prisma.user.upsert({
    where: { email },
    update: { name, role: Role.owner },
    create: { email, name, password: passwordHash, role: Role.owner },
  });
  console.log(`✓ Owner account ready: ${email}`);

  // Idempotent menu seeding — only seed when menu is empty
  const menuItemCount = await prisma.menuItem.count();

  if (menuItemCount === 0) {
    await prisma.menuItem.create({
      data: {
        name: "Chicken Tikka Biryani",
        category: "Biryani",
        isActive: true,
        sizes: {
          create: [
            { label: "500 ml", price: 100, sortOrder: 0 },
            { label: "750 ml", price: 150, sortOrder: 1 },
            { label: "1000 ml", price: 200, sortOrder: 2 },
          ],
        },
      },
    });
    console.log("✓ Created Chicken Tikka Biryani");

    await prisma.menuItem.create({
      data: {
        name: "Paneer Tikka Biryani",
        category: "Biryani",
        isActive: true,
        sizes: {
          create: [
            { label: "500 ml", price: 100, sortOrder: 0 },
            { label: "750 ml", price: 150, sortOrder: 1 },
            { label: "1000 ml", price: 200, sortOrder: 2 },
          ],
        },
      },
    });
    console.log("✓ Created Paneer Tikka Biryani");

    console.warn(
      "\n⚠️  PLACEHOLDER PRICES: Rs 100/150/200 are sample values." +
        "\n   Edit actual prices at /menu before real use.\n"
    );
  } else {
    console.log("Menu already has items; skipping menu seed.");
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
