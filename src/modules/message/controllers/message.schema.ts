import { z } from "zod";

const ObjectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid id");

export const IdParamsSchema = z.object({
	id: ObjectIdSchema,
});

export const ListMessagesSchema = z.object({
	conversation_id: ObjectIdSchema.optional(),
	page: z.coerce.number().int().min(1).optional(),
	per_page: z.coerce.number().int().min(1).optional(),
});

const TimestampSchema = z.iso.datetime().nullable().optional();

export const CreateMessageSchema = z.object({
	conversation_id: ObjectIdSchema,
	sender_id: ObjectIdSchema,
	message: z.string().min(1).max(5000),
	reply_to_id: ObjectIdSchema.nullable().optional(),
	delivered_at: TimestampSchema,
	read_at: TimestampSchema,
});

export const UpdateMessageSchema = z.object({
	conversation_id: ObjectIdSchema.optional(),
	sender_id: ObjectIdSchema.optional(),
	message: z.string().min(1).max(5000).optional(),
	delivered_at: TimestampSchema,
	read_at: TimestampSchema,
});
