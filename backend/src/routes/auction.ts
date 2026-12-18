import { Router } from "express";
import { getAuction } from "../services/auction.service.ts";

export const auctionRouter = Router();
auctionRouter.get("/tickets", getAuction);
