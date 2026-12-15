-- CreateTable
CREATE TABLE "freebie_entries" (
    "id" UUID NOT NULL,
    "event_id" UUID NOT NULL,
    "menu_item_id" UUID,
    "item_name" TEXT NOT NULL,
    "size_label" TEXT NOT NULL,
    "unit_price" DECIMAL(10,2) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "recipient" TEXT NOT NULL,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "freebie_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "freebie_entries_event_id_idx" ON "freebie_entries"("event_id");

-- AddForeignKey
ALTER TABLE "freebie_entries" ADD CONSTRAINT "freebie_entries_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "freebie_entries" ADD CONSTRAINT "freebie_entries_menu_item_id_fkey" FOREIGN KEY ("menu_item_id") REFERENCES "menu_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "freebie_entries" ADD CONSTRAINT "freebie_entries_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

