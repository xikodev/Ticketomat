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
import { db } from "./prisma/db.ts";

const app: Express = express();

app.get("/api/v1/ticket", async (req: Request, res: Response) => {
    const a = await db.orm.public.Auction.limit(15).include("event").all();
    res.json(await db.orm.public.Auction.limit(15).include("event").all());
});

app.listen(3000, () => {
    console.log("Express server listening at 3000");
});
