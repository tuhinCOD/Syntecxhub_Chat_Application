import { z } from "zod";

const ObjectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid id");

export const IdParamsSchema = z.object({
	id: ObjectIdSchema,
});

export const CreateConversationSchema = z
	.object({
		user_one_id: ObjectIdSchema,
		user_two_id: ObjectIdSchema,
	})
	.superRefine((data, ctx) => {
		if (data.user_one_id.toLowerCase() === data.user_two_id.toLowerCase()) {
			ctx.addIssue({
				code: "custom",
				path: ["user_two_id"],
				message: "A conversation must be between two different users",
			});
		}
	});

export const UpdateConversationSchema = z
	.object({
		user_one_id: ObjectIdSchema.optional(),
		user_two_id: ObjectIdSchema.optional(),
	})
	.superRefine((data, ctx) => {
		if (
			data.user_one_id &&
			data.user_two_id &&
			data.user_one_id.toLowerCase() === data.user_two_id.toLowerCase()
		) {
			ctx.addIssue({
				code: "custom",
				path: ["user_two_id"],
				message: "A conversation must be between two different users",
			});
		}
	});
