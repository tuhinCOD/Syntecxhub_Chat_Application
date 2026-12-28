import { Worker } from "bullmq";

import { redis } from "@/framework/redis/redis.js";

export const userblockWorker = new Worker(
	"default",
	async (job) => {
		console.log("Processing job:", job.name, job.data);
	},
	{
		connection: redis,
	},
);

userblockWorker.on("completed", (job) => {
	console.log(`Job ${job.id} completed`);
});

userblockWorker.on("failed", (job, error) => {
	console.error(`Job ${job?.id} failed:`, error);
});
