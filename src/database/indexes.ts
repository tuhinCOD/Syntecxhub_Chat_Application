import {
	emailOtps,
	passwordResetTokens,
	refreshTokens,
	users,
} from "@/modules/auth/database/models/user.js";
import { conversations } from "@/modules/conversation/database/models/conversation.js";
import { messages } from "@/modules/message/database/models/message.js";
import { userblocks } from "@/modules/userblock/database/models/userblock.js";

export async function ensureIndexes() {
	await Promise.all([
		users.createIndex(
			{ email: 1 },
			{ unique: true, name: "users_email_unique" },
		),
		emailOtps.createIndex({ email: 1 }, { name: "email_otps_email" }),
		emailOtps.createIndex(
			{ expiresAt: 1 },
			{ expireAfterSeconds: 0, name: "email_otps_expiry_ttl" },
		),
		passwordResetTokens.createIndex(
			{ email: 1 },
			{ name: "password_reset_tokens_email" },
		),
		passwordResetTokens.createIndex(
			{ expiresAt: 1 },
			{ expireAfterSeconds: 0, name: "password_reset_tokens_expiry_ttl" },
		),
		refreshTokens.createIndex(
			{ jti: 1 },
			{ unique: true, name: "refresh_tokens_jti_unique" },
		),
		refreshTokens.createIndex(
			{ userId: 1 },
			{ name: "refresh_tokens_user_id" },
		),
		refreshTokens.createIndex(
			{ expiresAt: 1 },
			{ expireAfterSeconds: 0, name: "refresh_tokens_expiry_ttl" },
		),
		conversations.createIndex(
			{ user_one_id: 1, user_two_id: 1 },
			{ unique: true, name: "conversations_pair_unique" },
		),
		conversations.createIndex(
			{ user_two_id: 1 },
			{ name: "conversations_user_two_id" },
		),
		messages.createIndex(
			{ conversation_id: 1, createdAt: -1 },
			{ name: "messages_conversation_created" },
		),
		messages.createIndex({ sender_id: 1 }, { name: "messages_sender_id" }),
		messages.createIndex(
			{ reply_to_id: 1 },
			{ name: "messages_reply_to_id", sparse: true },
		),
		userblocks.createIndex(
			{ user_id: 1, blocker_user_id: 1 },
			{ unique: true, name: "userblocks_pair_unique" },
		),
		userblocks.createIndex(
			{ blocker_user_id: 1 },
			{ name: "userblocks_blocker_user_id" },
		),
	]);
}
