-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('cash', 'upi');
-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "payment_method" "PaymentMethod";
-- CreateTable
CREATE TABLE "petty_cash_entries" (
    "id" UUID NOT NULL,
    "event_id" UUID NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "petty_cash_entries_pkey" PRIMARY KEY ("id")
);
-- CreateIndex
CREATE INDEX "petty_cash_entries_event_id_idx" ON "petty_cash_entries"("event_id");
-- AddForeignKey
ALTER TABLE "petty_cash_entries" ADD CONSTRAINT "petty_cash_entries_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "petty_cash_entries" ADD CONSTRAINT "petty_cash_entries_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
