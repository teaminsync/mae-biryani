/**
 * Seed script — creates the owner account only. Menu items are managed in
 * the app at /menu.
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
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
