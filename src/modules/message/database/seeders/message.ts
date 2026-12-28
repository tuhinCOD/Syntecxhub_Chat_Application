import { users } from "@/modules/auth/database/models/user.js";
import { conversations } from "@/modules/conversation/database/models/conversation.js";
import { messages } from "@/modules/message/database/models/message.js";

export const table = messages;

export default async function MessageSeeder() {
	const admin = await users.findOne({ email: "admin@example.com" });
	const member = await users.findOne({ email: "user@example.com" });

	if (!admin || !member) {
		console.log("Message seeder skipped: seed users not found");
		return;
	}

	const conversation = await conversations.findOne({
		$or: [
			{ user_one_id: admin._id, user_two_id: member._id },
			{ user_one_id: member._id, user_two_id: admin._id },
		],
	});

	if (!conversation) {
		console.log("Message seeder skipped: seed conversation not found");
		return;
	}

	const existing = await messages.findOne({
		conversation_id: conversation._id,
	});
	if (existing) {
		console.log("Message seeder completed");
		return;
	}

	const now = new Date();
	await messages.insertOne({
		conversation_id: conversation._id,
		sender_id: admin._id,
		message: "Hello! Welcome to the chat.",
		delivered_at: now,
		read_at: null,
		createdAt: now,
		updatedAt: now,
	});

	await conversations.updateOne(
		{ _id: conversation._id },
		{ $set: { updatedAt: now } },
	);

	console.log("Message seeder completed");
}
