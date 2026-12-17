import { db } from "./db.ts";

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
function seedDb(events: TicketmasterEvent[]) {
    const eventsDb = events
        .filter(
            (e) =>
                e._embedded.venues[0] !== undefined &&
                e.dates.start.dateTime !== undefined,
        )
        .map((event) => ({
            name: event.name,
            startsAt: new Date(event.dates.start.dateTime!),
            venue: event._embedded.venues[0]!.name,
            provider: "Ticketmaster",
            providerEventId: event.id,
        }));

    return db.orm.public.Event.createAndCount(eventsDb, {
        onConflict: "skip",
        conflictOn: ["provider", "providerEventId"],
    });
}

const res = await fetch(EXTERNAL_URL);
const json: TicketmasterResponse = await res.json();
seedDb(json._embedded.events);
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
