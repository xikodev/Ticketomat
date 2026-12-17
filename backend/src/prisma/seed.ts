import { db } from "./db.ts";
import { config } from "dotenv";
config();

const apiKey = process.env["TICKETMASTER_API_KEY"];
if (apiKey === undefined) {
    throw new Error(
        "TICKETMASTER_API_KEY enviroment variable must be set before seeding the database.",
    );
}
// Looks for events that happen in January 2027 in London
// This selection had to be done to reduce the amount of events
const EXTRNAL_URL = `https://app.ticketmaster.com/discovery/v2/events?apikey=${apiKey}&locale=*&startDateTime=2027-01-01T00:00:00Z&endDateTime=2027-02-01T00:00:00Z&city=London`;
const DEFAULT_SIZE = 20;
const rateLimitPerSec = 5;
const maxEvents = 1000; // Max paging depth
const maxPages = maxEvents / DEFAULT_SIZE;

type TicketmasterEvent = {
    name: string;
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

function seedDb(event: TicketmasterEvent) {
    if (event._embedded.venues[0] === undefined) {
        return;
    }
    if (event.dates.start.dateTime === undefined) {
        return;
    }

    const dbEvent = {
        name: event.name,
        startsAt: new Date(event.dates.start.dateTime),
        venue: event._embedded.venues[0]?.name,
    };

    db.orm.public.Event.create(dbEvent);
}

const res = await fetch(EXTRNAL_URL);
const json: TicketmasterResponse = await res.json();
json._embedded.events.forEach((e) => seedDb(e));
const totalPages = json.page.totalPages;

async function callExtrnalWithPage(page: number) {
    const res = await fetch(EXTRNAL_URL + `&page=${page}`);
    if (!res.ok) {
        console.error("An error occured:", res, await res.json());
    }
    const json: TicketmasterResponse = await res.json();
    json._embedded.events.forEach((e) => seedDb(e));
}

const firstTimer = new Promise((resolve) => setTimeout(resolve, 1500));
await firstTimer;
function getNextEvent(
    lastPage: number,
    totalPages: number,
    rateLimitPerSec: number,
    maxEvents: number,
) {
    console.log(
        `Inserted rows: ${lastPage + 1}/${Math.min(maxPages, totalPages)}`,
    );
    const nextPage = lastPage + 1;
    if (nextPage >= Math.min(totalPages, maxPages)) {
        return;
    }

    callExtrnalWithPage(nextPage);
    setTimeout(
        () => getNextEvent(nextPage, totalPages, rateLimitPerSec, maxEvents),
        1100 / rateLimitPerSec,
    );
}
getNextEvent(0, totalPages, rateLimitPerSec, maxEvents);
