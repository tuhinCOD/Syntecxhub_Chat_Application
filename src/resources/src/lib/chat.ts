import { api } from "@/lib/api";

export type ChatUser = {
	id: string;
	name: string;
	email: string;
	image: string | null;
	status: boolean;
	last_seen_at: string | null;
	emailVerifiedAt?: string | null;
	createdAt?: string | null;
	updatedAt?: string | null;
};

export type Conversation = {
	id: string;
	user_one_id: string;
	user_two_id: string;
	createdAt: string;
	updatedAt: string;
};

export type ReplyPreview = {
	id: string;
	sender_id: string;
	sender_name: string;
	message: string;
};

export type ChatMessage = {
	id: string;
	conversation_id: string;
	sender_id: string;
	message: string;
	reply_to_id?: string | null;
	reply_to?: ReplyPreview | null;
	delivered_at: string | null;
	read_at: string | null;
	createdAt: string;
	updatedAt: string;
};

export type Userblock = {
	id: string;
	user_id: string;
	blocker_user_id: string;
	createdAt: string;
	updatedAt: string;
};

export type Paginated<T> = {
	current_page: number;
	data: T[];
	last_page: number;
	per_page: number;
	total: number;
};

export const chatApi = {
	listUsers: (
		params: { search?: string; page?: number; per_page?: number } = {},
	) => api.get<Paginated<ChatUser>>("/user", { per_page: 100, ...params }),

	updateUser: (id: string, payload: { name: string; image?: File | null }) => {
		if (payload.image) {
			const formData = new FormData();
			formData.append("name", payload.name);
			formData.append("image", payload.image);
			return api.putForm<ChatUser>(`/user/${id}`, formData);
		}
		return api.put<ChatUser>(`/user/${id}`, { name: payload.name });
	},

	listConversations: (params: { page?: number; per_page?: number } = {}) =>
		api.get<Paginated<Conversation>>("/conversation", {
			per_page: 100,
			...params,
		}),

	createConversation: (userOneId: string, userTwoId: string) =>
		api.post<Conversation>("/conversation", {
			user_one_id: userOneId,
			user_two_id: userTwoId,
		}),

	deleteConversation: (id: string) =>
		api.delete<{ id: string }>(`/conversation/${id}`),

	listMessages: (conversationId: string, page = 1, perPage = 50) =>
		api.get<Paginated<ChatMessage>>("/message", {
			conversation_id: conversationId,
			page,
			per_page: perPage,
		}),

	createMessage: (payload: {
		conversation_id: string;
		sender_id: string;
		message: string;
		reply_to_id?: string | null;
	}) => api.post<ChatMessage>("/message", payload),

	updateMessage: (id: string, payload: { message: string }) =>
		api.put<ChatMessage>(`/message/${id}`, payload),

	deleteMessage: (id: string) => api.delete<{ id: string }>(`/message/${id}`),

	markDelivered: (id: string) =>
		api.put<ChatMessage>(`/message/${id}/delivered`),

	markRead: (id: string) => api.put<ChatMessage>(`/message/${id}/read`),

	listBlocks: (params: { page?: number; per_page?: number } = {}) =>
		api.get<Paginated<Userblock>>("/userblock", { per_page: 100, ...params }),

	createBlock: (blockerUserId: string, userId: string) =>
		api.post<Userblock>("/userblock", {
			user_id: userId,
			blocker_user_id: blockerUserId,
		}),

	deleteBlock: (id: string) => api.delete<{ id: string }>(`/userblock/${id}`),
};
