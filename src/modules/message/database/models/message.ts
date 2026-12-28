import type { ObjectId, WithId } from "mongodb";
import { db } from "@/database/index.js";

export interface Message {
	_id?: ObjectId;
	conversation_id: ObjectId;
	sender_id: ObjectId;
	message: string;
	reply_to_id?: ObjectId | null;
	delivered_at: Date | null;
	read_at: Date | null;
	createdAt: Date;
	updatedAt: Date;
}

export type MessageDocument = WithId<Message>;

export const messages = db.collection<Message>("messages");
