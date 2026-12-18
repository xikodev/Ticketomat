import { db } from "./db.ts";

const testUser = await db.orm.public.User.upsert({
    create: {
        username: "TestUser",
        email: "test@example.com",
        emailVerified: true,
    },
    update: {
        username: "TestUser",
        emailVerified: true,
    },
    conflictOn: {
        email: "test@example.com",
    },
});

const apiKey = process.env["TICKETMASTER_API_KEY"];
if (apiKey === undefined) {
    throw new Error(
        "TICKETMASTER_API_KEY environment variable must be set before seeding the database.",
    );
}
// Looks for events that happen in January 2027 in London
// This selection had to be done to reduce the amount of events
const EXTERNAL_URL = `https://app.ticketmaster.com/discovery/v2/events?apikey=${apiKey}&locale=*&startDateTime=2027-01-01T00:00:00Z&endDateTime=2027-02-01T00:00:00Z&city=London`;
const DEFAULT_SIZE = 20;
const rateLimitPerSec = 5;
const maxEvents = 1000; // Max paging depth
const maxPages = maxEvents / DEFAULT_SIZE;

type TicketmasterEvent = {
    name: string;
    id: string;
    dates: {
        start: {
            dateTime: string | undefined;
        };
    };
    _embedded: {
        venues: {
            name: string;
        }[];
    };
};
type TicketmasterResponse = {
    _embedded: {
        events: TicketmasterEvent[];
    };
    page: {
        totalPages: number;
    };
};

const fetchCallPool: Promise<void>[] = [];

async function seedDb(events: TicketmasterEvent[]) {
    const eventsDb = events
        .filter(
            (e) =>
                e._embedded.venues[0] !== undefined &&
                e.dates.start.dateTime !== undefined,
        )
        .map((event) => {
            return {
                name: event.name,
                startsAt: new Date(event.dates.start.dateTime!),
                venue: event._embedded.venues[0]!.name,
                provider: "Ticketmaster",
                providerEventId: event.id,
            };
        });

    const eventsCreated = await db.orm.public.Event.createAll(eventsDb, {
        onConflict: "skip",
        conflictOn: ["provider", "providerEventId"],
    });
    for (const e of eventsCreated) {
        const randomTimeDelta = Math.floor(
            (new Date(e.startsAt).valueOf() - new Date().valueOf()) *
                Math.random(),
        );
        const auctionStartTime = new Date(
            new Date().valueOf() + randomTimeDelta,
        );
        const ONE_WEEK_MS = 1000 * 60 * 60 * 24 * 7;
        const auctionEndTime = new Date(
            auctionStartTime.valueOf() + ONE_WEEK_MS,
        );

        const startingPrice = Math.ceil(100 * Math.random());
        const minBidIcrement = Math.ceil(0.05 * startingPrice);

        await db.orm.public.Auction.create({
            sellerId: testUser.id,
            eventId: e.id,
            startsAt: auctionStartTime,
            endsAt: auctionEndTime,
            startingPrice: String(startingPrice),
            minBidIncrement: String(minBidIcrement),
        });
    }
}

const res = await fetch(EXTERNAL_URL);
const json: TicketmasterResponse = await res.json();
await seedDb(json._embedded.events);
const totalPages = json.page.totalPages;

async function callExternalWithPage(page: number) {
    const res = await fetch(EXTERNAL_URL + `&page=${page}`);
    if (!res.ok) {
        console.error("An error occurred:", res, await res.json());
        return;
    }
    const json: TicketmasterResponse = await res.json();
    await seedDb(json._embedded.events);
}

const firstTimer = new Promise((resolve) => setTimeout(resolve, 1500));
await firstTimer;
async function getNextEvent(
    lastPage: number,
    totalPages: number,
    rateLimitPerSec: number,
    maxPages: number,
) {
    console.log(
        `Inserted rows: ${lastPage + 1}/${Math.min(maxPages, totalPages)}`,
    );
    const nextPage = lastPage + 1;
    if (nextPage >= Math.min(totalPages, maxPages)) {
        await Promise.all(fetchCallPool);
        await db.close();
        return;
    }

    fetchCallPool.push(callExternalWithPage(nextPage));
    setTimeout(
        () => getNextEvent(nextPage, totalPages, rateLimitPerSec, maxPages),
        1100 / rateLimitPerSec,
    );
}
getNextEvent(0, totalPages, rateLimitPerSec, maxPages);
