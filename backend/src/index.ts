import express, { type Express } from "express";
import cors from "cors";
import { app as nodeApp } from "./app.ts";
import { config } from "./config.ts";
import { auctionRouter } from "./routes/auction.ts";

const app: Express = express();

// Auth routes enforce their own strict CORS, Origin, and CSRF checks.
app.use((req, res, next) => {
    if (req.path.startsWith("/auth/")) {
        nodeApp(req, res);
        return;
    }
    next();
});
app.use(
    cors({
        origin: config.origins,
        credentials: true,
    }),
);
app.use(auctionRouter);
app.use(nodeApp);

app.listen(config.port, config.host, () => {
    console.log(
        `Express server listening at http://${config.host}:${config.port}`,
    );
});
