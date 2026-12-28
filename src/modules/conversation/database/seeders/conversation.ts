import { users } from "@/modules/auth/database/models/user.js";
import { conversations } from "@/modules/conversation/database/models/conversation.js";

export const table = conversations;

export default async function ConversationSeeder() {
	const admin = await users.findOne({ email: "admin@example.com" });
	const member = await users.findOne({ email: "user@example.com" });

	if (!admin || !member) {
		console.log("Conversation seeder skipped: seed users not found");
		return;
	}

	const now = new Date();
	await conversations.updateOne(
		{
			$or: [
				{ user_one_id: admin._id, user_two_id: member._id },
				{ user_one_id: member._id, user_two_id: admin._id },
			],
		},
		{
			$set: { updatedAt: now },
			$setOnInsert: {
				user_one_id: admin._id,
				user_two_id: member._id,
				createdAt: now,
			},
		},
		{ upsert: true },
	);

	console.log("Conversation seeder completed");
}
