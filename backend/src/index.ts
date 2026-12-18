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
import cors from "cors";
import { db } from "./prisma/db.ts";

const app: Express = express();
const frontendUrl = process.env["FRONTEND_URL"];
app.use(
    cors({
        origin: frontendUrl,
    }),
);

app.get("/api/v1/ticket", async (req: Request, res: Response) => {
    res.json(
        await db.orm.public.Auction.orderBy((a) => a.endsAt.asc())
            .limit(15)
            .include("event")
            .all(),
    );
});

app.listen(3000, () => {
    console.log("Express server listening at 3000");
});
