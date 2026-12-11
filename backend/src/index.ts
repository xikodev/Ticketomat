// import { createServer } from "node:http";

// import { app } from "./app.js";
// import { config } from "./config.js";
//
// const server = createServer(app);
//
// server.on("error", (error) => {
//     console.error("Server failed:", error);
//     process.exitCode = 1;
// });
//
// server.listen(config.port, config.host, () => {
//     console.log(`Backend listening on http://${config.host}:${config.port}`);
// });

import express, { type Express, type Request, type Response } from "express";
import { prisma } from "./lib/prisma";

const app: Express = express();

app.get("/api/v1/ticket", async (req: Request, res: Response) => {
    res.json(
        await prisma.ticket.findMany({
            include: {
                venue: true,
                pricing: true,
                seats: true,
            },
        }),
    );
});

app.listen(3000, () => {
    console.log("Express server listening at 3000");
});
