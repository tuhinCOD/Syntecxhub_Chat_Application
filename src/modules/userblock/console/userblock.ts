import { Queue } from "bullmq";

import { redis } from "@/framework/redis/redis.js";

export const userblockQueue = new Queue("default", {
	connection: redis,
});

export async function userblockJob(data: Record<string, unknown> = {}) {
	return userblockQueue.add("userblock", data);
}
