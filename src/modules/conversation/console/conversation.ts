import { Queue } from "bullmq";

import { redis } from "@/framework/redis/redis.js";

export const conversationQueue = new Queue("default", {
	connection: redis,
});

export async function conversationJob(data: Record<string, unknown> = {}) {
	return conversationQueue.add("conversation", data);
}
