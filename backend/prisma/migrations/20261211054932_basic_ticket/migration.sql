-- CreateTable
CREATE TABLE "Ticket" (
    "id" TEXT NOT NULL,
    "lotNumber" TEXT NOT NULL,
    "artist" TEXT NOT NULL,
    "eventTitle" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "auctionEndsAt" TIMESTAMP(3) NOT NULL,
    "bidCount" INTEGER NOT NULL DEFAULT 0,
    "venueId" TEXT NOT NULL,
    "pricingId" TEXT NOT NULL,
    "seatsId" TEXT NOT NULL,

    CONSTRAINT "Ticket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Venue" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "country" TEXT NOT NULL,

    CONSTRAINT "Venue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Pricing" (
    "id" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "faceValue" DECIMAL(65,30) NOT NULL,
    "buyNowPrice" DECIMAL(65,30),
    "currentBid" DECIMAL(65,30) NOT NULL,
    "minBidIncrement" DECIMAL(65,30) NOT NULL,

    CONSTRAINT "Pricing_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Seats" (
    "id" TEXT NOT NULL,
    "section" TEXT NOT NULL,
    "quanity" INTEGER NOT NULL,

    CONSTRAINT "Seats_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Venue_name_key" ON "Venue"("name");

-- AddForeignKey
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_venueId_fkey" FOREIGN KEY ("venueId") REFERENCES "Venue"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_pricingId_fkey" FOREIGN KEY ("pricingId") REFERENCES "Pricing"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_seatsId_fkey" FOREIGN KEY ("seatsId") REFERENCES "Seats"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
