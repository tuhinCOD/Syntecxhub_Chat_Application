import { z } from "zod";

const ObjectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid id");

export const IdParamsSchema = z.object({
	id: ObjectIdSchema,
});

export const ListUserblockSchema = z.object({
	user_id: ObjectIdSchema.optional(),
	blocker_user_id: ObjectIdSchema.optional(),
	page: z.coerce.number().int().min(1).optional(),
	per_page: z.coerce.number().int().min(1).optional(),
});

export const CreateUserblockSchema = z
	.object({
		user_id: ObjectIdSchema,
		blocker_user_id: ObjectIdSchema,
	})
	.superRefine((data, ctx) => {
		if (data.user_id.toLowerCase() === data.blocker_user_id.toLowerCase()) {
			ctx.addIssue({
				code: "custom",
				path: ["user_id"],
				message: "A user cannot block themselves",
			});
		}
	});

export const UpdateUserblockSchema = z
	.object({
		user_id: ObjectIdSchema.optional(),
		blocker_user_id: ObjectIdSchema.optional(),
	})
	.superRefine((data, ctx) => {
		if (
			data.user_id &&
			data.blocker_user_id &&
			data.user_id.toLowerCase() === data.blocker_user_id.toLowerCase()
		) {
			ctx.addIssue({
				code: "custom",
				path: ["user_id"],
				message: "A user cannot block themselves",
			});
		}
	});
