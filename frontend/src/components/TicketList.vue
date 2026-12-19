<script setup lang="ts">
import TicketCard, { type Ticket } from "./Ticket.vue";
import { onMounted, ref } from "vue";
type TicketData = {
    id: number;
    endsAt: string;
    eventId: number;
    seatNumber: string | null;
    seatRow: string | null;
    section: string | null;
    sellerId: number;
    startingPrice: string;
    minBidIncrement: string;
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

const tickets = ref<Ticket[]>([]);
onMounted(async () => {
    const apiUrl = (import.meta.env.VITE_API_URL || "/api").replace(/\/$/, "");
    const res = await fetch(`${apiUrl}/tickets`);
    const data: TicketData[] = await res.json();

    console.log(
        Number(data[0].startingPrice) + Number(data[0].minBidIncrement),
    );
    console.log(Number(data[0].startingPrice));
    console.log(Number(data[0].minBidIncrement));
    tickets.value = data.map((t) => ({
        id: t.id.toString(),
        lotNumber: t.eventId.toString(),
        artist: "Test Artist",
        eventTitle: t.event.name,
        category: t.event.provider ?? "Internal",
        startsAt: new Date(t.event.startsAt),
        auctionEndsAt: t.endsAt,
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
            minBidIncrement: Number(t.minBidIncrement),
        },
        seats: {
            section: "A-1",
            quantity: 2,
        },
    }));
});
</script>
<template>
    <div v-for="ticket in tickets" key="ticket.id" class="flex flex-col gap-2">
        <TicketCard :ticket="ticket" />
    </div>
</template>
