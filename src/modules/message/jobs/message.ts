import { Worker } from "bullmq";

import { redis } from "@/framework/redis/redis.js";

export const messageWorker = new Worker(
	"default",
	async (job) => {
		console.log("Processing job:", job.name, job.data);
	},
	{
		connection: redis,
	},
);

messageWorker.on("completed", (job) => {
	console.log(`Job ${job.id} completed`);
});

messageWorker.on("failed", (job, error) => {
	console.error(`Job ${job?.id} failed:`, error);
});
