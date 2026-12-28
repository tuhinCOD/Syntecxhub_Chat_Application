import type { Request, Response } from "express";
import { StatusCodes } from "http-status-codes";
import type { Filter } from "mongodb";
import { toObjectId } from "@/database";
import { paginateQuery } from "@/framework/database/paginate";
import { validate } from "@/framework/http/validate";
import logger from "@/framework/logger/logger";
import { users } from "@/modules/auth/database/models/user.js";
import {
	type Userblock,
	type UserblockDocument,
	userblocks,
} from "../database/models/userblock.js";
import {
	CreateUserblockSchema,
	IdParamsSchema,
	ListUserblockSchema,
	UpdateUserblockSchema,
} from "./userblock.schema.js";

function sanitizeUserblock(userblock: UserblockDocument) {
	return {
		id: userblock._id.toString(),
		user_id: userblock.user_id.toString(),
		blocker_user_id: userblock.blocker_user_id.toString(),
		createdAt: userblock.createdAt.toISOString(),
		updatedAt: userblock.updatedAt.toISOString(),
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
	userId: NonNullable<ReturnType<typeof toObjectId>>,
	blockerUserId: NonNullable<ReturnType<typeof toObjectId>>,
): Filter<Userblock> {
	return { user_id: userId, blocker_user_id: blockerUserId };
}

async function ensureUsersExist(
	userId: NonNullable<ReturnType<typeof toObjectId>>,
	blockerUserId: NonNullable<ReturnType<typeof toObjectId>>,
) {
	const [blocked, blocker] = await Promise.all([
		users.findOne({ _id: userId }, { projection: { _id: 1 } }),
		users.findOne({ _id: blockerUserId }, { projection: { _id: 1 } }),
	]);

	if (blocked && blocker) return null;

	return {
		...(blocked ? {} : { user_id: ["User not found"] }),
		...(blocker ? {} : { blocker_user_id: ["User not found"] }),
	};
}

/**
 * @swagger
 * /api/userblock:
 *   get:
 *     tags: [Userblock]
 *     summary: List blocks involving the authenticated user
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - in: query
 *         name: user_id
 *         schema:
 *           type: string
 *       - in: query
 *         name: blocker_user_id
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
 *         description: Userblock list fetched successfully
 *       401:
 *         description: Unauthorized
 *       500:
 *         description: Internal server error
 */
export const index = async (req: Request, res: Response) => {
	try {
		const authId = toObjectId(req.auth?.id);
		const query = await validate(ListUserblockSchema, req.query);
		const filter: Filter<Userblock> = authId
			? { $or: [{ user_id: authId }, { blocker_user_id: authId }] }
			: {};

		if (query.user_id) {
			const userId = toObjectId(query.user_id);
			if (userId) filter.user_id = userId;
		}
		if (query.blocker_user_id) {
			const blockerId = toObjectId(query.blocker_user_id);
			if (blockerId) filter.blocker_user_id = blockerId;
		}

		const result = await paginateQuery<UserblockDocument>({
			page: query.page ?? 1,
			perPage: query.per_page ?? 15,
			path: `${req.protocol}://${req.get("host")}${req.originalUrl}`,
			total: () => userblocks.countDocuments(filter),
			data: (limit, offset) =>
				userblocks
					.find(filter)
					.sort({ updatedAt: -1 })
					.skip(offset)
					.limit(limit)
					.toArray(),
		});

		return res.status(StatusCodes.OK).json({
			message: "Userblock list fetched successfully",
			data: { ...result, data: result.data.map(sanitizeUserblock) },
		});
	} catch (error) {
		return sendError(res, error, "Failed to fetch userblocks");
	}
};

/**
 * @swagger
 * /api/userblock/{id}:
 *   get:
 *     tags: [Userblock]
 *     summary: Get a userblock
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
 *         description: Userblock fetched successfully
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Forbidden
 *       404:
 *         description: Userblock not found
 *       500:
 *         description: Internal server error
 */
export const show = async (req: Request, res: Response) => {
	try {
		const { id } = await validate(IdParamsSchema, req.params);
		const userblockId = toObjectId(id);
		const userblock = userblockId
			? await userblocks.findOne({ _id: userblockId })
			: null;

		if (!userblock) {
			return res
				.status(StatusCodes.NOT_FOUND)
				.json({ message: "Userblock not found" });
		}

		const authId = toObjectId(req.auth?.id);
		if (
			!authId ||
			(!userblock.user_id.equals(authId) &&
				!userblock.blocker_user_id.equals(authId))
		) {
			return res.status(StatusCodes.FORBIDDEN).json({
				message: "You are not involved in this block",
			});
		}

		return res.status(StatusCodes.OK).json({
			message: "Userblock fetched successfully",
			data: sanitizeUserblock(userblock),
		});
	} catch (error) {
		return sendError(res, error, "Failed to fetch userblock");
	}
};

/**
 * @swagger
 * /api/userblock:
 *   post:
 *     tags: [Userblock]
 *     summary: Block a user
 *     security:
 *       - BearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [user_id, blocker_user_id]
 *             properties:
 *               user_id:
 *                 type: string
 *               blocker_user_id:
 *                 type: string
 *     responses:
 *       201:
 *         description: Userblock created successfully
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Forbidden
 *       409:
 *         description: Block already exists
 *       422:
 *         description: Validation failed
 *       500:
 *         description: Internal server error
 */
export const store = async (req: Request, res: Response) => {
	try {
		const body = await validate(CreateUserblockSchema, req.body);
		const userId = toObjectId(body.user_id);
		const blockerId = toObjectId(body.blocker_user_id);
		const authId = toObjectId(req.auth?.id);

		if (!userId || !blockerId) {
			return res.status(StatusCodes.UNPROCESSABLE_ENTITY).json({
				message: "Validation failed",
			});
		}

		if (!authId || !blockerId.equals(authId)) {
			return res.status(StatusCodes.FORBIDDEN).json({
				message: "You can only create blocks for yourself",
			});
		}

		const errors = await ensureUsersExist(userId, blockerId);
		if (errors) {
			return res.status(StatusCodes.UNPROCESSABLE_ENTITY).json({
				message: "Validation failed",
				errors,
			});
		}

		const existing = await userblocks.findOne(pairFilter(userId, blockerId));
		if (existing) {
			return res
				.status(StatusCodes.CONFLICT)
				.json({ message: "Block already exists" });
		}

		const now = new Date();
		const inserted = await userblocks.insertOne({
			user_id: userId,
			blocker_user_id: blockerId,
			createdAt: now,
			updatedAt: now,
		});
		const userblock = await userblocks.findOne({ _id: inserted.insertedId });

		return res.status(StatusCodes.CREATED).json({
			message: "Userblock created successfully",
			data: userblock ? sanitizeUserblock(userblock) : null,
		});
	} catch (error) {
		return sendError(res, error, "Failed to create userblock");
	}
};

/**
 * @swagger
 * /api/userblock/{id}:
 *   put:
 *     tags: [Userblock]
 *     summary: Update a userblock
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
 *               user_id:
 *                 type: string
 *               blocker_user_id:
 *                 type: string
 *     responses:
 *       200:
 *         description: Userblock updated successfully
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Forbidden
 *       404:
 *         description: Userblock or user not found
 *       409:
 *         description: Block already exists
 *       422:
 *         description: Validation failed
 *       500:
 *         description: Internal server error
 */
export const update = async (req: Request, res: Response) => {
	try {
		const { id } = await validate(IdParamsSchema, req.params);
		const body = await validate(UpdateUserblockSchema, req.body);
		const userblockId = toObjectId(id);
		const userblock = userblockId
			? await userblocks.findOne({ _id: userblockId })
			: null;

		if (!userblock) {
			return res
				.status(StatusCodes.NOT_FOUND)
				.json({ message: "Userblock not found" });
		}

		const authId = toObjectId(req.auth?.id);
		if (!authId || !userblock.blocker_user_id.equals(authId)) {
			return res.status(StatusCodes.FORBIDDEN).json({
				message: "Only the blocker can modify this block",
			});
		}

		const userId = body.user_id ? toObjectId(body.user_id) : userblock.user_id;
		const blockerId = body.blocker_user_id
			? toObjectId(body.blocker_user_id)
			: userblock.blocker_user_id;

		if (!userId || !blockerId) {
			return res.status(StatusCodes.UNPROCESSABLE_ENTITY).json({
				message: "Validation failed",
			});
		}

		if (!blockerId.equals(authId)) {
			return res.status(StatusCodes.FORBIDDEN).json({
				message: "You can only create blocks for yourself",
			});
		}

		if (
			!userId.equals(userblock.user_id) ||
			!blockerId.equals(userblock.blocker_user_id)
		) {
			const errors = await ensureUsersExist(userId, blockerId);
			if (errors) {
				return res.status(StatusCodes.UNPROCESSABLE_ENTITY).json({
					message: "Validation failed",
					errors,
				});
			}

			const existing = await userblocks.findOne(pairFilter(userId, blockerId));
			if (existing && !existing._id.equals(userblock._id)) {
				return res
					.status(StatusCodes.CONFLICT)
					.json({ message: "Block already exists" });
			}
		}

		await userblocks.updateOne(
			{ _id: userblock._id },
			{
				$set: {
					user_id: userId,
					blocker_user_id: blockerId,
					updatedAt: new Date(),
				},
			},
		);
		const updated = await userblocks.findOne({ _id: userblock._id });

		return res.status(StatusCodes.OK).json({
			message: "Userblock updated successfully",
			data: updated ? sanitizeUserblock(updated) : null,
		});
	} catch (error) {
		return sendError(res, error, "Failed to update userblock");
	}
};

/**
 * @swagger
 * /api/userblock/{id}:
 *   delete:
 *     tags: [Userblock]
 *     summary: Remove a block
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
 *         description: Userblock deleted successfully
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Forbidden
 *       404:
 *         description: Userblock not found
 *       500:
 *         description: Internal server error
 */
export const destroy = async (req: Request, res: Response) => {
	try {
		const { id } = await validate(IdParamsSchema, req.params);
		const userblockId = toObjectId(id);
		const userblock = userblockId
			? await userblocks.findOne({ _id: userblockId })
			: null;

		if (!userblock) {
			return res
				.status(StatusCodes.NOT_FOUND)
				.json({ message: "Userblock not found" });
		}

		const authId = toObjectId(req.auth?.id);
		if (!authId || !userblock.blocker_user_id.equals(authId)) {
			return res.status(StatusCodes.FORBIDDEN).json({
				message: "Only the blocker can remove this block",
			});
		}

		await userblocks.deleteOne({ _id: userblock._id });

		return res.status(StatusCodes.OK).json({
			message: "Userblock deleted successfully",
			data: { id },
		});
	} catch (error) {
		return sendError(res, error, "Failed to delete userblock");
	}
};
