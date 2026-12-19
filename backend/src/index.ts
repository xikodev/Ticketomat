import express, { type Express } from "express";
import cors from "cors";
import { app as nodeApp } from "./app.ts";
import { auctionRouter } from "./routes/auction.ts";

const app: Express = express();
const frontendUrl = process.env["FRONTEND_URL"];
app.use(
    cors({
        origin: frontendUrl,
        credentials: true,
    }),
);
app.use(auctionRouter);
app.use(nodeApp);

app.listen(3000, () => {
    console.log("Express server listening at 3000");
});
