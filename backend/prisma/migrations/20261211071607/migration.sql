/*
  Warnings:

  - A unique constraint covering the columns `[seatsId]` on the table `Ticket` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[pricingId]` on the table `Ticket` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateIndex
CREATE UNIQUE INDEX "Ticket_seatsId_key" ON "Ticket"("seatsId");

-- CreateIndex
CREATE UNIQUE INDEX "Ticket_pricingId_key" ON "Ticket"("pricingId");
