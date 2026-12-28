import type { Request, Response } from "express";
import { StatusCodes } from "http-status-codes";
import type { Filter } from "mongodb";
import { toObjectId } from "@/database";
import { paginateQuery } from "@/framework/database/paginate";
import { validate } from "@/framework/http/validate";
import logger from "@/framework/logger/logger";
import { users } from "@/modules/auth/database/models/user.js";
import {
	type Conversation,
	type ConversationDocument,
	conversations,
} from "../database/models/conversation.js";
import {
	CreateConversationSchema,
	IdParamsSchema,
	UpdateConversationSchema,
} from "./conversation.schema.js";

function sanitizeConversation(conversation: ConversationDocument) {
	return {
		id: conversation._id.toString(),
		user_one_id: conversation.user_one_id.toString(),
		user_two_id: conversation.user_two_id.toString(),
		createdAt: conversation.createdAt.toISOString(),
		updatedAt: conversation.updatedAt.toISOString(),
	};
}

function sendError(res: Response, error: unknown, fallbackMessage: string) {
	if (
		typeof error === "object" &&
		error !== null &&
		"status" in error &&
		"message" in error &&
		"errors" in error
	) {
		const validationError = error as {
			status: number;
			message: string;
			errors: unknown;
		};
		return res.status(validationError.status).json({
			message: validationError.message,
			errors: validationError.errors,
		});
	}

	logger.error(`${fallbackMessage}:`, { error });
	return res
		.status(StatusCodes.INTERNAL_SERVER_ERROR)
		.json({ message: fallbackMessage });
}

function pairFilter(
	one: NonNullable<ReturnType<typeof toObjectId>>,
	two: NonNullable<ReturnType<typeof toObjectId>>,
): Filter<Conversation> {
	return {
		$or: [
			{ user_one_id: one, user_two_id: two },
			{ user_one_id: two, user_two_id: one },
		],
	};
}

function isParticipant(
	conversation: ConversationDocument,
	userId: ReturnType<typeof toObjectId>,
) {
	return (
		!!userId &&
		(conversation.user_one_id.equals(userId) ||
			conversation.user_two_id.equals(userId))
	);
}

async function ensureUsersExist(
	one: NonNullable<ReturnType<typeof toObjectId>>,
	two: NonNullable<ReturnType<typeof toObjectId>>,
) {
	const [first, second] = await Promise.all([
		users.findOne({ _id: one }, { projection: { _id: 1 } }),
		users.findOne({ _id: two }, { projection: { _id: 1 } }),
	]);

	if (first && second) return null;

	return {
		...(first ? {} : { user_one_id: ["User not found"] }),
		...(second ? {} : { user_two_id: ["User not found"] }),
	};
}

/**
 * @swagger
 * /api/conversation:
 *   get:
 *     tags: [Conversation]
 *     summary: List conversations of the authenticated user
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *       - in: query
 *         name: per_page
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Conversation list fetched successfully
 *       401:
 *         description: Unauthorized
 *       500:
 *         description: Internal server error
 */
export const index = async (req: Request, res: Response) => {
	try {
		const authId = toObjectId(req.auth?.id);
		const filter: Filter<Conversation> = authId
			? { $or: [{ user_one_id: authId }, { user_two_id: authId }] }
			: {};

		const result = await paginateQuery<ConversationDocument>({
			page: Number(req.query.page) || 1,
			perPage: Number(req.query.per_page) || 15,
			path: `${req.protocol}://${req.get("host")}${req.originalUrl}`,
			total: () => conversations.countDocuments(filter),
			data: (limit, offset) =>
				conversations
					.find(filter)
					.sort({ updatedAt: -1 })
					.skip(offset)
					.limit(limit)
					.toArray(),
		});

		return res.status(StatusCodes.OK).json({
			message: "Conversation list fetched successfully",
			data: { ...result, data: result.data.map(sanitizeConversation) },
		});
	} catch (error) {
		return sendError(res, error, "Failed to fetch conversations");
	}
};

/**
 * @swagger
 * /api/conversation/{id}:
 *   get:
 *     tags: [Conversation]
 *     summary: Get a conversation
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Conversation fetched successfully
 *       403:
 *         description: Forbidden
 *       404:
 *         description: Conversation not found
 *       500:
 *         description: Internal server error
 */
export const show = async (req: Request, res: Response) => {
	try {
		const { id } = await validate(IdParamsSchema, req.params);
		const conversationId = toObjectId(id);
		const conversation = conversationId
			? await conversations.findOne({ _id: conversationId })
			: null;

		if (!conversation) {
			return res
				.status(StatusCodes.NOT_FOUND)
				.json({ message: "Conversation not found" });
		}

		if (!isParticipant(conversation, toObjectId(req.auth?.id))) {
			return res
				.status(StatusCodes.FORBIDDEN)
				.json({ message: "You are not a participant in this conversation" });
		}

		return res.status(StatusCodes.OK).json({
			message: "Conversation fetched successfully",
			data: sanitizeConversation(conversation),
		});
	} catch (error) {
		return sendError(res, error, "Failed to fetch conversation");
	}
};

/**
 * @swagger
 * /api/conversation:
 *   post:
 *     tags: [Conversation]
 *     summary: Create a conversation between two users
 *     security:
 *       - BearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [user_one_id, user_two_id]
 *             properties:
 *               user_one_id:
 *                 type: string
 *               user_two_id:
 *                 type: string
 *     responses:
 *       201:
 *         description: Conversation created successfully
 *       409:
 *         description: Conversation already exists
 *       422:
 *         description: Validation failed
 *       500:
 *         description: Internal server error
 */
export const store = async (req: Request, res: Response) => {
	try {
		const body = await validate(CreateConversationSchema, req.body);
		const one = toObjectId(body.user_one_id);
		const two = toObjectId(body.user_two_id);

		if (!one || !two) {
			return res.status(StatusCodes.UNPROCESSABLE_ENTITY).json({
				message: "Validation failed",
			});
		}

		const missing = await ensureUsersExist(one, two);
		if (missing) {
			return res.status(StatusCodes.UNPROCESSABLE_ENTITY).json({
				message: "Validation failed",
				errors: missing,
			});
		}

		const existing = await conversations.findOne(pairFilter(one, two));
		if (existing) {
			return res.status(StatusCodes.CONFLICT).json({
				message: "Conversation already exists",
				data: sanitizeConversation(existing),
			});
		}

		const now = new Date();
		const inserted = await conversations.insertOne({
			user_one_id: one,
			user_two_id: two,
			createdAt: now,
			updatedAt: now,
		});
		const conversation = await conversations.findOne({
			_id: inserted.insertedId,
		});

		return res.status(StatusCodes.CREATED).json({
			message: "Conversation created successfully",
			data: conversation ? sanitizeConversation(conversation) : null,
		});
	} catch (error) {
		return sendError(res, error, "Failed to create conversation");
	}
};

/**
 * @swagger
 * /api/conversation/{id}:
 *   put:
 *     tags: [Conversation]
 *     summary: Update a conversation
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               user_one_id:
 *                 type: string
 *               user_two_id:
 *                 type: string
 *     responses:
 *       200:
 *         description: Conversation updated successfully
 *       403:
 *         description: Forbidden
 *       404:
 *         description: Conversation not found
 *       409:
 *         description: Conversation already exists
 *       422:
 *         description: Validation failed
 *       500:
 *         description: Internal server error
 */
export const update = async (req: Request, res: Response) => {
	try {
		const { id } = await validate(IdParamsSchema, req.params);
		const body = await validate(UpdateConversationSchema, req.body);
		const conversationId = toObjectId(id);
		const conversation = conversationId
			? await conversations.findOne({ _id: conversationId })
			: null;

		if (!conversation) {
			return res
				.status(StatusCodes.NOT_FOUND)
				.json({ message: "Conversation not found" });
		}

		if (!isParticipant(conversation, toObjectId(req.auth?.id))) {
			return res
				.status(StatusCodes.FORBIDDEN)
				.json({ message: "You are not a participant in this conversation" });
		}

		const one = body.user_one_id
			? toObjectId(body.user_one_id)
			: conversation.user_one_id;
		const two = body.user_two_id
			? toObjectId(body.user_two_id)
			: conversation.user_two_id;

		if (!one || !two) {
			return res.status(StatusCodes.UNPROCESSABLE_ENTITY).json({
				message: "Validation failed",
			});
		}

		if (one.equals(two)) {
			return res.status(StatusCodes.UNPROCESSABLE_ENTITY).json({
				message: "Validation failed",
				errors: {
					user_two_id: ["A conversation must be between two different users"],
				},
			});
		}

		const missing = await ensureUsersExist(one, two);
		if (missing) {
			return res.status(StatusCodes.UNPROCESSABLE_ENTITY).json({
				message: "Validation failed",
				errors: missing,
			});
		}

		const duplicate = await conversations.findOne({
			...pairFilter(one, two),
			_id: { $ne: conversation._id },
		});
		if (duplicate) {
			return res.status(StatusCodes.CONFLICT).json({
				message: "Conversation already exists",
				data: sanitizeConversation(duplicate),
			});
		}

		await conversations.updateOne(
			{ _id: conversation._id },
			{
				$set: {
					user_one_id: one,
					user_two_id: two,
					updatedAt: new Date(),
				},
			},
		);

		const updated = await conversations.findOne({ _id: conversation._id });
		return res.status(StatusCodes.OK).json({
			message: "Conversation updated successfully",
			data: updated ? sanitizeConversation(updated) : null,
		});
	} catch (error) {
		return sendError(res, error, "Failed to update conversation");
	}
};

/**
 * @swagger
 * /api/conversation/{id}:
 *   delete:
 *     tags: [Conversation]
 *     summary: Delete a conversation
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Conversation deleted successfully
 *       403:
 *         description: Forbidden
 *       404:
 *         description: Conversation not found
 *       500:
 *         description: Internal server error
 */
export const destroy = async (req: Request, res: Response) => {
	try {
		const { id } = await validate(IdParamsSchema, req.params);
		const conversationId = toObjectId(id);
		const conversation = conversationId
			? await conversations.findOne({ _id: conversationId })
			: null;

		if (!conversation) {
			return res
				.status(StatusCodes.NOT_FOUND)
				.json({ message: "Conversation not found" });
		}

		if (!isParticipant(conversation, toObjectId(req.auth?.id))) {
			return res
				.status(StatusCodes.FORBIDDEN)
				.json({ message: "You are not a participant in this conversation" });
		}

		await conversations.deleteOne({ _id: conversation._id });

		return res.status(StatusCodes.OK).json({
			message: "Conversation deleted successfully",
			data: { id },
		});
	} catch (error) {
		return sendError(res, error, "Failed to delete conversation");
	}
};
