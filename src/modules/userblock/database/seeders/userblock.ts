import { users } from "@/modules/auth/database/models/user.js";
import { userblocks } from "@/modules/userblock/database/models/userblock.js";

export const table = userblocks;

export default async function UserblockSeeder() {
	const admin = await users.findOne({ email: "admin@example.com" });
	const member = await users.findOne({ email: "user@example.com" });

	if (!admin || !member) {
		console.log("Userblock seeder skipped: seed users not found");
		return;
	}

	const existing = await userblocks.findOne({
		user_id: member._id,
		blocker_user_id: admin._id,
	});
	if (existing) {
		console.log("Userblock seeder completed");
		return;
	}

	const now = new Date();
	await userblocks.insertOne({
		user_id: member._id,
		blocker_user_id: admin._id,
		createdAt: now,
		updatedAt: now,
	});

	console.log("Userblock seeder completed");
}
