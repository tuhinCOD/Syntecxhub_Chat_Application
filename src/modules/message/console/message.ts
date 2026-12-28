import { Queue } from "bullmq";

import { redis } from "@/framework/redis/redis.js";

export const messageQueue = new Queue("default", {
	connection: redis,
});

export async function messageJob(data: Record<string, unknown> = {}) {
	return messageQueue.add("message", data);
}
