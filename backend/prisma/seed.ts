import "dotenv/config";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

const connectionString = process.env["DATABASE_URL"];
if (!connectionString) {
    throw new Error("DATABASE_URL environment variable is not set");
}

const pool = new Pool({ connectionString });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

interface SeedTicket {
    id: string;
    lotNumber: string;
    category: string;
    artist: string;
    eventTitle: string;
    venue: {
        name: string;
        city: string;
        country: string;
    };
    seats: {
        section: string;
        quantity: number;
    };
    pricing: {
        currency: string;
        faceValue: number;
        buyNowPrice: number | null;
        currentBid: number;
        minBidIncrement: number;
    };
    auctionEndsAt: Date;
    bidCount: number;
}

const tickets: SeedTicket[] = [
    {
        id: "tk-4092",
        lotNumber: "TK-4092",
        category: "ARENA_TOUR",
        artist: "Radiohead",
        eventTitle: "25th Anniversary World Tour",
        venue: {
            name: "The O2 Arena",
            city: "London",
            country: "UK",
        },
        seats: {
            section: "Floor Standing GA",
            quantity: 2,
        },
        pricing: {
            currency: "USD",
            faceValue: 175,
            buyNowPrice: 195,
            currentBid: 128,
            minBidIncrement: 10,
        },
        auctionEndsAt: new Date("2026-11-20T02:12:00Z"),
        bidCount: 47,
    },
    {
        id: "tk-5110",
        lotNumber: "TK-5110",
        category: "FESTIVAL",
        artist: "Various Artists",
        eventTitle: "Summer Sound Festival — Weekend Pass",
        venue: {
            name: "Parco Sempione",
            city: "Milan",
            country: "IT",
        },
        seats: {
            section: "General Admission",
            quantity: 1,
        },
        pricing: {
            currency: "EUR",
            faceValue: 240,
            buyNowPrice: 260,
            currentBid: 205,
            minBidIncrement: 5,
        },
        auctionEndsAt: new Date("2026-11-22T18:00:00Z"),
        bidCount: 12,
    },
    {
        id: "tk-6021",
        lotNumber: "TK-6021",
        category: "THEATRE",
        artist: "Royal Shakespeare Company",
        eventTitle: "Hamlet",
        venue: {
            name: "Barbican Theatre",
            city: "London",
            country: "UK",
        },
        seats: {
            section: "Stalls",
            quantity: 3,
        },
        pricing: {
            currency: "GBP",
            faceValue: 85,
            buyNowPrice: null,
            currentBid: 92,
            minBidIncrement: 2,
        },
        auctionEndsAt: new Date("2026-11-18T12:00:00Z"),
        bidCount: 9,
    },
    {
        id: "tk-7354",
        lotNumber: "TK-7354",
        category: "SPORTS",
        artist: "Dinamo Zagreb vs. Hajduk Split",
        eventTitle: "Eternal Derby",
        venue: {
            name: "Stadion Maksimir",
            city: "Zagreb",
            country: "HR",
        },
        seats: {
            section: "East Stand",
            quantity: 2,
        },
        pricing: {
            currency: "EUR",
            faceValue: 40,
            buyNowPrice: 70,
            currentBid: 0,
            minBidIncrement: 1,
        },
        auctionEndsAt: new Date("2026-12-01T20:00:00Z"),
        bidCount: 0,
    },
];

async function main() {
    for (const item of tickets) {
        const venue = await prisma.venue.upsert({
            where: { name: item.venue.name },
            update: {
                city: item.venue.city,
                country: item.venue.country,
            },
            create: {
                name: item.venue.name,
                city: item.venue.city,
                country: item.venue.country,
            },
        });

        const pricingId = `pricing-${item.id}`;
        const pricing = await prisma.pricing.upsert({
            where: { id: pricingId },
            update: {
                currency: item.pricing.currency,
                faceValue: item.pricing.faceValue,
                buyNowPrice: item.pricing.buyNowPrice,
                currentBid: item.pricing.currentBid,
                minBidIncrement: item.pricing.minBidIncrement,
            },
            create: {
                id: pricingId,
                currency: item.pricing.currency,
                faceValue: item.pricing.faceValue,
                buyNowPrice: item.pricing.buyNowPrice,
                currentBid: item.pricing.currentBid,
                minBidIncrement: item.pricing.minBidIncrement,
            },
        });

        const seatsId = `seats-${item.id}`;
        const seats = await prisma.seats.upsert({
            where: { id: seatsId },
            update: {
                section: item.seats.section,
                quantity: item.seats.quantity,
            },
            create: {
                id: seatsId,
                section: item.seats.section,
                quantity: item.seats.quantity,
            },
        });

        await prisma.ticket.upsert({
            where: { id: item.id },
            update: {
                lotNumber: item.lotNumber,
                artist: item.artist,
                eventTitle: item.eventTitle,
                category: item.category,
                auctionEndsAt: item.auctionEndsAt,
                bidCount: item.bidCount,
                venueId: venue.id,
                pricingId: pricing.id,
                seatsId: seats.id,
            },
            create: {
                id: item.id,
                lotNumber: item.lotNumber,
                artist: item.artist,
                eventTitle: item.eventTitle,
                category: item.category,
                auctionEndsAt: item.auctionEndsAt,
                bidCount: item.bidCount,
                venueId: venue.id,
                pricingId: pricing.id,
                seatsId: seats.id,
            },
        });
    }

    console.log(`Seeded ${tickets.length} tickets.`);
}

main()
    .then(async () => {
        await prisma.$disconnect();
        await pool.end();
    })
    .catch(async (e) => {
        console.error(e);
        await prisma.$disconnect();
        await pool.end();
        process.exit(1);
    });
