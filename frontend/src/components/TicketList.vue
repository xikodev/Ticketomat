<script setup lang="ts">
import type { Ticket } from "./Ticket.vue";
type TicketData = {
    id: number;
    endsAt: Date;
    eventId: number;
    seatNumber: string | null;
    seatRow: string | null;
    section: string | null;
    sellerId: number;
    startingPrice: string;
    startsAt: Date;
    event: {
        id: number;
        provider: string | null;
        startsAt: Date;
        coverUrl: string | null;
        name: string;
        providerEventId: string | null;
        venue: string;
    };
};

const BACKEND_URL = "http://localhost:3000";
const res = await fetch(BACKEND_URL + "/api/v1/tickets");
const data: TicketData[] = await res.json();
const tickets: Ticket[] = data.map((t) => ({
    id: t.id.toString(),
    lotNumber: t.eventId.toString(),
    artist: "Test Artist",
    eventTitle: t.event.name,
    category: t.event.provider ?? "Internal",
    auctionEndsAt: t.endsAt.toISOString(),
    bidCount: 0,
    venue: {
        country: "UK",
        city: "London",
        name: t.event.venue,
    },
    pricing: {
        currency: "Pound",
        faceValue: 10,
        buyNowPrice: 20,
        currentBid: Number(t.startingPrice),
        minBidIncrement: 2,
    },
    seats: {
        section: "A-1",
        quantity: 2,
    },
}));
</script>
<template>
    <div v-for="ticket in tickets" key="ticket.id" class="flex flex-col gap-2">
        <Ticket :ticket="ticket" />
    </div>
</template>
