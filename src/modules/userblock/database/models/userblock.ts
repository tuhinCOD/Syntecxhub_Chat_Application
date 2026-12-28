import type { ObjectId, WithId } from "mongodb";
import { db } from "@/database/index.js";

export interface Userblock {
	_id?: ObjectId;
	user_id: ObjectId;
	blocker_user_id: ObjectId;
	createdAt: Date;
	updatedAt: Date;
}

export type UserblockDocument = WithId<Userblock>;

export const userblocks = db.collection<Userblock>("userblocks");
