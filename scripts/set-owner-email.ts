/**
 * One-off: change a user's login email (for example the owner's).
 * Run against the target DB with its connection string in DATABASE_URL, e.g. (PowerShell):
 *   $env:OLD_EMAIL="owner@mae-biryani.local"; $env:NEW_EMAIL="owner@mae.com"; npx tsx scripts/set-owner-email.ts
 */
import { Prisma, PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function main() {
  const oldEmail = (process.env.OLD_EMAIL ?? "").toLowerCase().trim();
  const newEmail = (process.env.NEW_EMAIL ?? "").toLowerCase().trim();
  if (!oldEmail || !newEmail) {
    console.error("Set OLD_EMAIL and NEW_EMAIL.");
    process.exit(1);
  }
  if (!EMAIL_RE.test(newEmail)) {
    console.error("NEW_EMAIL is not a valid email address.");
    process.exit(1);
  }
  if (oldEmail === newEmail) {
    console.error("OLD_EMAIL and NEW_EMAIL are the same.");
    process.exit(1);
  }
  try {
    const user = await prisma.user.update({ where: { email: oldEmail }, data: { email: newEmail } });
    console.log(`Email changed to ${user.email} (role: ${user.role}).`);
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2025") {
      console.error("No user found with OLD_EMAIL.");
    } else if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      console.error("A user with NEW_EMAIL already exists.");
    } else {
      console.error(e instanceof Error ? e.message : e);
    }
    process.exit(1);
  }
}

main().finally(() => prisma.$disconnect());
