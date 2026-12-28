import type { ObjectId, WithId } from "mongodb";
import { db } from "@/database/index.js";

export interface Conversation {
	_id?: ObjectId;
	user_one_id: ObjectId;
	user_two_id: ObjectId;
	createdAt: Date;
	updatedAt: Date;
}

export type ConversationDocument = WithId<Conversation>;

export const conversations = db.collection<Conversation>("conversations");
