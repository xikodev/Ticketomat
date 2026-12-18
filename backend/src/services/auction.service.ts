import type { Request, Response } from "express";
import { db } from "../prisma/db.ts";

export async function getAuction(_: Request, res: Response) {
    res.json(
        await db.orm.public.Auction.orderBy((a) => a.endsAt.asc())
            .limit(15)
            .include("event")
            .all(),
    );
}
