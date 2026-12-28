import type { Request, Response } from "express";
import { StatusCodes } from "http-status-codes";
import type { Filter, ObjectId } from "mongodb";
import { toObjectId } from "@/database";
import { paginateQuery } from "@/framework/database/paginate";
import { validate } from "@/framework/http/validate";
import logger from "@/framework/logger/logger";
import { emit } from "@/framework/realtime/socket";
import { users } from "@/modules/auth/database/models/user.js";
import {
	type ConversationDocument,
	conversations,
} from "@/modules/conversation/database/models/conversation.js";
import {
	type Message,
	type MessageDocument,
	messages,
} from "../database/models/message.js";
import {
	CreateMessageSchema,
	IdParamsSchema,
	ListMessagesSchema,
	UpdateMessageSchema,
} from "./message.schema.js";

type ReplyPreview = {
	id: string;
	sender_id: string;
	sender_name: string;
	message: string;
};

function sanitizeMessage(
	message: MessageDocument,
	replyTo: ReplyPreview | null = null,
) {
	return {
		id: message._id.toString(),
		conversation_id: message.conversation_id.toString(),
		sender_id: message.sender_id.toString(),
		message: message.message,
		reply_to_id: message.reply_to_id ? message.reply_to_id.toString() : null,
		reply_to: message.reply_to_id ? replyTo : null,
		delivered_at: message.delivered_at
			? message.delivered_at.toISOString()
			: null,
		read_at: message.read_at ? message.read_at.toISOString() : null,
		createdAt: message.createdAt.toISOString(),
		updatedAt: message.updatedAt.toISOString(),
	};
}

async function sanitizeMessages(list: MessageDocument[]) {
	const replyIdMap = new Map<string, ObjectId>();
	for (const item of list) {
		if (item.reply_to_id) {
			replyIdMap.set(item.reply_to_id.toString(), item.reply_to_id);
		}
	}
	const replyIds = [...replyIdMap.values()];
	if (replyIds.length === 0) {
		return list.map((item) => sanitizeMessage(item));
	}

	const parents = await messages.find({ _id: { $in: replyIds } }).toArray();
	const senderIdMap = new Map<string, ObjectId>();
	for (const parent of parents) {
		senderIdMap.set(parent.sender_id.toString(), parent.sender_id);
	}
	const senderIds = [...senderIdMap.values()];
	const authors = senderIds.length
		? await users
				.find({ _id: { $in: senderIds } }, { projection: { name: 1 } })
				.toArray()
		: [];
	const namesById = new Map(
		authors.map((author) => [author._id.toString(), author.name]),
	);
	const previews = new Map<string, ReplyPreview>();
	for (const parent of parents) {
		previews.set(parent._id.toString(), {
			id: parent._id.toString(),
			sender_id: parent.sender_id.toString(),
			sender_name: namesById.get(parent.sender_id.toString()) ?? "User",
			message: parent.message,
		});
	}

	return list.map((item) =>
		sanitizeMessage(
			item,
			item.reply_to_id
				? (previews.get(item.reply_to_id.toString()) ?? null)
				: null,
		),
	);
}

async function sanitizeMessageWithReply(message: MessageDocument) {
	const [result] = await sanitizeMessages([message]);
	return result ?? sanitizeMessage(message);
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

async function getAccessibleConversation(
	conversationId: ReturnType<typeof toObjectId>,
	authId: ReturnType<typeof toObjectId>,
) {
	const conversation = conversationId
		? await conversations.findOne({ _id: conversationId })
		: null;

	if (!conversation) return { conversation: null, forbidden: false };
	if (!isParticipant(conversation, authId)) {
		return { conversation: null, forbidden: true };
	}
	return { conversation, forbidden: false };
}

/**
 * @swagger
 * /api/message:
 *   get:
 *     tags: [Message]
 *     summary: List messages in conversations the authenticated user belongs to
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - in: query
 *         name: conversation_id
 *         schema:
 *           type: string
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
 *         description: Message list fetched successfully
 *       401:
 *         description: Unauthorized
 *       500:
 *         description: Internal server error
 */
export const index = async (req: Request, res: Response) => {
	try {
		const query = await validate(ListMessagesSchema, req.query);
		const authId = toObjectId(req.auth?.id);
		const userConversations = authId
			? await conversations
					.find({
						$or: [{ user_one_id: authId }, { user_two_id: authId }],
					})
					.project<Pick<ConversationDocument, "_id">>({ _id: 1 })
					.toArray()
			: [];
		const conversationIds = userConversations.map((c) => c._id);
		const filter: Filter<Message> = {
			conversation_id: { $in: conversationIds },
		};

		if (query.conversation_id) {
			const requestedId = toObjectId(query.conversation_id);
			if (
				!requestedId ||
				!conversationIds.some((id) => id.equals(requestedId))
			) {
				return res.status(StatusCodes.FORBIDDEN).json({
					message: "You are not a participant in this conversation",
				});
			}
			filter.conversation_id = requestedId;
		}

		const result = await paginateQuery<MessageDocument>({
			page: query.page ?? 1,
			perPage: query.per_page ?? 15,
			path: `${req.protocol}://${req.get("host")}${req.originalUrl}`,
			total: () => messages.countDocuments(filter),
			data: (limit, offset) =>
				messages
					.find(filter)
					.sort({ createdAt: -1 })
					.skip(offset)
					.limit(limit)
					.toArray(),
		});

		return res.status(StatusCodes.OK).json({
			message: "Message list fetched successfully",
			data: { ...result, data: await sanitizeMessages(result.data) },
		});
	} catch (error) {
		return sendError(res, error, "Failed to fetch messages");
	}
};

/**
 * @swagger
 * /api/message/{id}:
 *   get:
 *     tags: [Message]
 *     summary: Get a message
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
 *         description: Message fetched successfully
 *       403:
 *         description: Forbidden
 *       404:
 *         description: Message not found
 *       500:
 *         description: Internal server error
 */
export const show = async (req: Request, res: Response) => {
	try {
		const { id } = await validate(IdParamsSchema, req.params);
		const messageId = toObjectId(id);
		const message = messageId
			? await messages.findOne({ _id: messageId })
			: null;

		if (!message) {
			return res
				.status(StatusCodes.NOT_FOUND)
				.json({ message: "Message not found" });
		}

		const { forbidden } = await getAccessibleConversation(
			message.conversation_id,
			toObjectId(req.auth?.id),
		);
		if (forbidden) {
			return res.status(StatusCodes.FORBIDDEN).json({
				message: "You are not a participant in this conversation",
			});
		}

		return res.status(StatusCodes.OK).json({
			message: "Message fetched successfully",
			data: await sanitizeMessageWithReply(message),
		});
	} catch (error) {
		return sendError(res, error, "Failed to fetch message");
	}
};

/**
 * @swagger
 * /api/message:
 *   post:
 *     tags: [Message]
 *     summary: Create a message in a conversation
 *     security:
 *       - BearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [conversation_id, sender_id, message]
 *             properties:
 *               conversation_id:
 *                 type: string
 *               sender_id:
 *                 type: string
 *               message:
 *                 type: string
 *               reply_to_id:
 *                 type: string
 *                 nullable: true
 *               delivered_at:
 *                 type: string
 *                 format: date-time
 *                 nullable: true
 *               read_at:
 *                 type: string
 *                 format: date-time
 *                 nullable: true
 *     responses:
 *       201:
 *         description: Message created successfully
 *       403:
 *         description: Forbidden
 *       404:
 *         description: Conversation not found
 *       422:
 *         description: Validation failed
 *       500:
 *         description: Internal server error
 */
export const store = async (req: Request, res: Response) => {
	try {
		const body = await validate(CreateMessageSchema, req.body);
		const conversationId = toObjectId(body.conversation_id);
		const senderId = toObjectId(body.sender_id);

		if (!conversationId || !senderId) {
			return res.status(StatusCodes.UNPROCESSABLE_ENTITY).json({
				message: "Validation failed",
			});
		}

		const { conversation, forbidden } = await getAccessibleConversation(
			conversationId,
			toObjectId(req.auth?.id),
		);
		if (forbidden) {
			return res.status(StatusCodes.FORBIDDEN).json({
				message: "You are not a participant in this conversation",
			});
		}
		if (!conversation) {
			return res
				.status(StatusCodes.NOT_FOUND)
				.json({ message: "Conversation not found" });
		}

		if (
			!senderId.equals(conversation.user_one_id) &&
			!senderId.equals(conversation.user_two_id)
		) {
			return res.status(StatusCodes.UNPROCESSABLE_ENTITY).json({
				message: "Validation failed",
				errors: {
					sender_id: ["Sender must be a participant in this conversation"],
				},
			});
		}

		let replyToId: ObjectId | null = null;
		if (body.reply_to_id) {
			replyToId = toObjectId(body.reply_to_id);
			const parent = replyToId
				? await messages.findOne({ _id: replyToId })
				: null;
			if (!parent) {
				return res.status(StatusCodes.UNPROCESSABLE_ENTITY).json({
					message: "Validation failed",
					errors: {
						reply_to_id: ["The message being replied to does not exist"],
					},
				});
			}
			if (!parent.conversation_id.equals(conversationId)) {
				return res.status(StatusCodes.UNPROCESSABLE_ENTITY).json({
					message: "Validation failed",
					errors: {
						reply_to_id: [
							"Cannot reply to a message from another conversation",
						],
					},
				});
			}
		}

		const now = new Date();
		const inserted = await messages.insertOne({
			conversation_id: conversationId,
			sender_id: senderId,
			message: body.message,
			reply_to_id: replyToId,
			delivered_at: body.delivered_at ? new Date(body.delivered_at) : null,
			read_at: body.read_at ? new Date(body.read_at) : null,
			createdAt: now,
			updatedAt: now,
		});
		const message = await messages.findOne({ _id: inserted.insertedId });

		await conversations.updateOne(
			{ _id: conversationId },
			{ $set: { updatedAt: now } },
		);

			const payload = message ? await sanitizeMessageWithReply(message) : null;
		emit("message:created", payload);

		return res.status(StatusCodes.CREATED).json({
			message: "Message created successfully",
			data: payload,
		});
	} catch (error) {
		return sendError(res, error, "Failed to create message");
	}
};

/**
 * @swagger
 * /api/message/{id}:
 *   put:
 *     tags: [Message]
 *     summary: Update a message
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
 *               conversation_id:
 *                 type: string
 *               sender_id:
 *                 type: string
 *               message:
 *                 type: string
 *               delivered_at:
 *                 type: string
 *                 format: date-time
 *                 nullable: true
 *               read_at:
 *                 type: string
 *                 format: date-time
 *                 nullable: true
 *     responses:
 *       200:
 *         description: Message updated successfully
 *       403:
 *         description: Forbidden
 *       404:
 *         description: Message or conversation not found
 *       422:
 *         description: Validation failed
 *       500:
 *         description: Internal server error
 */
export const update = async (req: Request, res: Response) => {
	try {
		const { id } = await validate(IdParamsSchema, req.params);
		const body = await validate(UpdateMessageSchema, req.body);
		const messageId = toObjectId(id);
		const message = messageId
			? await messages.findOne({ _id: messageId })
			: null;

		if (!message) {
			return res
				.status(StatusCodes.NOT_FOUND)
				.json({ message: "Message not found" });
		}

		const authId = toObjectId(req.auth?.id);
		const current = await getAccessibleConversation(
			message.conversation_id,
			authId,
		);
		if (current.forbidden) {
			return res.status(StatusCodes.FORBIDDEN).json({
				message: "You are not a participant in this conversation",
			});
		}

		const conversationId = body.conversation_id
			? toObjectId(body.conversation_id)
			: message.conversation_id;
		const senderId = body.sender_id
			? toObjectId(body.sender_id)
			: message.sender_id;

		if (!conversationId || !senderId) {
			return res.status(StatusCodes.UNPROCESSABLE_ENTITY).json({
				message: "Validation failed",
			});
		}

		let conversation: ConversationDocument | null = current.conversation;
		if (!conversationId.equals(message.conversation_id)) {
			const next = await getAccessibleConversation(conversationId, authId);
			if (next.forbidden) {
				return res.status(StatusCodes.FORBIDDEN).json({
					message: "You are not a participant in this conversation",
				});
			}
			conversation = next.conversation;
			if (!conversation) {
				return res
					.status(StatusCodes.NOT_FOUND)
					.json({ message: "Conversation not found" });
			}
		}

		if (
			conversation &&
			!senderId.equals(conversation.user_one_id) &&
			!senderId.equals(conversation.user_two_id)
		) {
			return res.status(StatusCodes.UNPROCESSABLE_ENTITY).json({
				message: "Validation failed",
				errors: {
					sender_id: ["Sender must be a participant in this conversation"],
				},
			});
		}

		const updates: Partial<Message> = {
			conversation_id: conversationId,
			sender_id: senderId,
			updatedAt: new Date(),
		};
		if (body.message !== undefined) updates.message = body.message;
		if (body.delivered_at !== undefined) {
			updates.delivered_at = body.delivered_at
				? new Date(body.delivered_at)
				: null;
		}
		if (body.read_at !== undefined) {
			updates.read_at = body.read_at ? new Date(body.read_at) : null;
		}

		await messages.updateOne({ _id: message._id }, { $set: updates });
		const updated = await messages.findOne({ _id: message._id });
		const payload = updated ? await sanitizeMessageWithReply(updated) : null;
		emit("message:updated", payload);

		return res.status(StatusCodes.OK).json({
			message: "Message updated successfully",
			data: payload,
		});
	} catch (error) {
		return sendError(res, error, "Failed to update message");
	}
};

/**
 * @swagger
 * /api/message/{id}:
 *   delete:
 *     tags: [Message]
 *     summary: Delete a message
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
 *         description: Message deleted successfully
 *       403:
 *         description: Forbidden
 *       404:
 *         description: Message not found
 *       500:
 *         description: Internal server error
 */
export const destroy = async (req: Request, res: Response) => {
	try {
		const { id } = await validate(IdParamsSchema, req.params);
		const messageId = toObjectId(id);
		const message = messageId
			? await messages.findOne({ _id: messageId })
			: null;

		if (!message) {
			return res
				.status(StatusCodes.NOT_FOUND)
				.json({ message: "Message not found" });
		}

		const { forbidden } = await getAccessibleConversation(
			message.conversation_id,
			toObjectId(req.auth?.id),
		);
		if (forbidden) {
			return res.status(StatusCodes.FORBIDDEN).json({
				message: "You are not a participant in this conversation",
			});
		}

		await messages.deleteOne({ _id: message._id });
		emit("message:deleted", { id });

		return res.status(StatusCodes.OK).json({
			message: "Message deleted successfully",
			data: { id },
		});
	} catch (error) {
		return sendError(res, error, "Failed to delete message");
	}
};

async function markMessageTimestamp(
	req: Request,
	res: Response,
	field: "delivered_at" | "read_at",
	successMessage: string,
	fallbackMessage: string,
) {
	try {
		const { id } = await validate(IdParamsSchema, req.params);
		const messageId = toObjectId(id);
		const message = messageId
			? await messages.findOne({ _id: messageId })
			: null;

		if (!message) {
			return res
				.status(StatusCodes.NOT_FOUND)
				.json({ message: "Message not found" });
		}

		const authId = toObjectId(req.auth?.id);
		const { forbidden } = await getAccessibleConversation(
			message.conversation_id,
			authId,
		);
		if (forbidden) {
			return res.status(StatusCodes.FORBIDDEN).json({
				message: "You are not a participant in this conversation",
			});
		}

		if (authId && message.sender_id.equals(authId)) {
			return res.status(StatusCodes.FORBIDDEN).json({
				message: "Only the recipient can update delivery or read status",
			});
		}

		const set: Partial<Message> = {};
		if (!message[field]) set[field] = new Date();
		if (field === "read_at" && !message.delivered_at) {
			set.delivered_at = new Date();
		}

		if (Object.keys(set).length > 0) {
			set.updatedAt = new Date();
			await messages.updateOne({ _id: message._id }, { $set: set });
		}

		const updated = await messages.findOne({ _id: message._id });
		const payload = updated ? await sanitizeMessageWithReply(updated) : null;
		emit("message:updated", payload);

		return res.status(StatusCodes.OK).json({
			message: successMessage,
			data: payload,
		});
	} catch (error) {
		return sendError(res, error, fallbackMessage);
	}
}

/**
 * @swagger
 * /api/message/{id}/delivered:
 *   put:
 *     tags: [Message]
 *     summary: Mark a message as delivered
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
 *         description: Message delivery timestamp set
 *       403:
 *         description: Forbidden
 *       404:
 *         description: Message not found
 *       500:
 *         description: Internal server error
 */
export const markDelivered = async (req: Request, res: Response) =>
	markMessageTimestamp(
		req,
		res,
		"delivered_at",
		"Message marked as delivered",
		"Failed to mark message as delivered",
	);

/**
 * @swagger
 * /api/message/{id}/read:
 *   put:
 *     tags: [Message]
 *     summary: Mark a message as read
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
 *         description: Message read timestamp set
 *       403:
 *         description: Forbidden
 *       404:
 *         description: Message not found
 *       500:
 *         description: Internal server error
 */
export const markRead = async (req: Request, res: Response) =>
	markMessageTimestamp(
		req,
		res,
		"read_at",
		"Message marked as read",
		"Failed to mark message as read",
	);
