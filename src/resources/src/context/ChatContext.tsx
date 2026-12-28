import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { type AuthUser, getAuthUser, subscribeAuth } from "@/lib/auth";
import {
	type ChatMessage,
	type ChatUser,
	type Conversation,
	chatApi,
	type Userblock,
} from "@/lib/chat";
import { disconnectSocket, getSocket } from "@/lib/socket";

type ChatContextValue = {
	currentUser: AuthUser | null;
	users: ChatUser[];
	usersById: Record<string, ChatUser>;
	conversations: Conversation[];
	activeConversationId: string | null;
	activeConversation: Conversation | null;
	activePeer: ChatUser | null;
	selectConversation: (id: string | null) => void;
	messages: ChatMessage[];
	lastMessages: Record<string, ChatMessage>;
	loadingMessages: boolean;
	loadingConversations: boolean;
	hasMoreMessages: boolean;
	loadOlderMessages: () => Promise<ChatMessage[]>;
	blocks: Userblock[];
	blockedUserIds: string[];
	connected: boolean;
	error: string;
	clearError: () => void;
	startConversation: (peerId: string) => Promise<void>;
	deleteConversation: (id: string) => Promise<void>;
	sendMessage: (text: string, replyToId?: string | null) => Promise<void>;
	editMessage: (id: string, text: string) => Promise<void>;
	deleteMessage: (id: string) => Promise<void>;
	blockUser: (peerId: string) => Promise<void>;
	unblockUser: (blockId: string) => Promise<void>;
	refresh: () => Promise<void>;
	peerForConversation: (conversation: Conversation) => ChatUser | null;
};

const ChatContext = createContext<ChatContextValue | null>(null);

function sortByNewest<T extends { createdAt: string; updatedAt?: string }>(
	items: T[],
) {
	return [...items].sort(
		(a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
	);
}

function sortConversations(items: Conversation[]) {
	return [...items].sort(
		(a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
	);
}

function sortMessages(items: ChatMessage[]) {
	return [...items].sort(
		(a, b) =>
			new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() ||
			a.id.localeCompare(b.id),
	);
}

export function ChatProvider({ children }: { children: ReactNode }) {
	const [currentUser, setCurrentUser] = useState<AuthUser | null>(
		getAuthUser(),
	);
	const [users, setUsers] = useState<ChatUser[]>([]);
	const [conversations, setConversations] = useState<Conversation[]>([]);
	const [blocks, setBlocks] = useState<Userblock[]>([]);
	const [activeConversationId, setActiveId] = useState<string | null>(null);
	const [messages, setMessages] = useState<ChatMessage[]>([]);
	const [lastMessages, setLastMessages] = useState<Record<string, ChatMessage>>(
		{},
	);
	const [messagePage, setMessagePage] = useState(1);
	const [messageLastPage, setMessageLastPage] = useState(1);
	const [loadingMessages, setLoadingMessages] = useState(false);
	const [loadingConversations, setLoadingConversations] = useState(true);
	const [connected, setConnected] = useState(false);
	const [error, setError] = useState("");

	const currentUserRef = useRef<AuthUser | null>(currentUser);
	const conversationsRef = useRef<Conversation[]>(conversations);
	const activeIdRef = useRef<string | null>(activeConversationId);
	const messagesRef = useRef<ChatMessage[]>(messages);
	const lastMessagesRef = useRef<Record<string, ChatMessage>>(lastMessages);
	const messagePageRef = useRef(messagePage);
	const messageLastPageRef = useRef(messageLastPage);

	useEffect(() => {
		currentUserRef.current = currentUser;
	}, [currentUser]);

	useEffect(() => {
		conversationsRef.current = conversations;
	}, [conversations]);

	useEffect(() => {
		activeIdRef.current = activeConversationId;
	}, [activeConversationId]);

	useEffect(() => {
		messagesRef.current = messages;
	}, [messages]);

	useEffect(() => {
		lastMessagesRef.current = lastMessages;
	}, [lastMessages]);

	useEffect(() => subscribeAuth(setCurrentUser), []);

	const upsertMessage = useCallback((message: ChatMessage) => {
		if (
			!conversationsRef.current.some(
				(conversation) => conversation.id === message.conversation_id,
			)
		) {
			return;
		}

		if (activeIdRef.current === message.conversation_id) {
			setMessages((prev) => {
				const exists = prev.some((item) => item.id === message.id);
				const merged = prev.map((item) => {
					if (item.id === message.id) {
						return {
							...message,
							reply_to: message.reply_to ?? item.reply_to ?? null,
						};
					}
					const reply = item.reply_to;
					if (reply && reply.id === message.id) {
						return {
							...item,
							reply_to: {
								id: message.id,
								sender_id: message.sender_id,
								sender_name: reply.sender_name,
								message: message.message,
							},
						};
					}
					return item;
				});
				return sortMessages(
					exists
						? merged
						: [...merged, { ...message, reply_to: message.reply_to ?? null }],
				);
			});
		}

		setLastMessages((prev) => {
			const current = prev[message.conversation_id];
			if (
				current &&
				new Date(current.createdAt).getTime() >=
					new Date(message.createdAt).getTime()
			) {
				return prev;
			}
			return { ...prev, [message.conversation_id]: message };
		});

		setConversations((prev) =>
			sortConversations(
				prev.map((conversation) =>
					conversation.id === message.conversation_id
						? { ...conversation, updatedAt: message.createdAt }
						: conversation,
				),
			),
		);
	}, []);

	const removeMessage = useCallback((id: string) => {
		const target = messagesRef.current.find((item) => item.id === id);
		setMessages((prev) =>
			prev
				.filter((item) => item.id !== id)
				.map((item) =>
					item.reply_to?.id === id ? { ...item, reply_to: null } : item,
				),
		);
		if (!target) return;
		setLastMessages((prev) => {
			if (prev[target.conversation_id]?.id !== id) return prev;
			const remaining = messagesRef.current
				.filter(
					(item) =>
						item.conversation_id === target.conversation_id && item.id !== id,
				)
				.sort(
					(a, b) =>
						new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
				);
			const next = { ...prev };
			if (remaining[0]) {
				next[target.conversation_id] = remaining[0];
			} else {
				delete next[target.conversation_id];
			}
			return next;
		});
	}, []);

	const loadUsers = useCallback(async () => {
		const res = await chatApi.listUsers();
		setUsers(res.data?.data ?? []);
	}, []);

	const loadBlocks = useCallback(async () => {
		const res = await chatApi.listBlocks();
		setBlocks(res.data?.data ?? []);
	}, []);

	const selectConversation = useCallback(
		async (id: string | null) => {
			activeIdRef.current = id;
			setActiveId(id);
			setMessages([]);
			messagePageRef.current = 1;
			messageLastPageRef.current = 1;
			setMessagePage(1);
			setMessageLastPage(1);
			setError("");
			if (!id) return;

			setLoadingMessages(true);
			try {
				const res = await chatApi.listMessages(id, 1, 50);
				if (activeIdRef.current !== id) return;
				const list = res.data?.data ?? [];
				setMessages(sortMessages(list));
				const currentPage = res.data?.current_page ?? 1;
				const lastPage = res.data?.last_page ?? 1;
				messagePageRef.current = currentPage;
				messageLastPageRef.current = lastPage;
				setMessagePage(currentPage);
				setMessageLastPage(lastPage);

				if (list.length > 0) {
					const newest = [...list].sort(
						(a, b) =>
							new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
					)[0];
					if (newest) {
						setLastMessages((prev) => ({ ...prev, [id]: newest }));
					}
				}

				const myId = currentUserRef.current?.id;
				const incoming = myId
					? list.filter(
							(item) =>
								item.sender_id !== myId &&
								(!item.read_at || !item.delivered_at),
						)
					: [];
				await Promise.all(
					incoming.map((item) =>
						chatApi
							.markRead(item.id)
							.then((updated) => {
								if (updated.data) upsertMessage(updated.data);
							})
							.catch(() => undefined),
					),
				);
			} catch (err) {
				if (activeIdRef.current === id) {
					setError(
						err instanceof Error ? err.message : "Failed to load messages",
					);
				}
			} finally {
				if (activeIdRef.current === id) setLoadingMessages(false);
			}
		},
		[upsertMessage],
	);

	const loadConversations = useCallback(async () => {
		setLoadingConversations(true);
		try {
			const [usersRes, conversationsRes, blocksRes] = await Promise.all([
				chatApi.listUsers(),
				chatApi.listConversations(),
				chatApi.listBlocks(),
			]);
			const userList = usersRes.data?.data ?? [];
			const conversationList = sortConversations(
				conversationsRes.data?.data ?? [],
			);
			setUsers(userList);
			setConversations(conversationList);
			conversationsRef.current = conversationList;
			setBlocks(blocksRes.data?.data ?? []);

			const recentEntries = await Promise.all(
				conversationList.slice(0, 40).map(async (conversation) => {
					try {
						const res = await chatApi.listMessages(conversation.id, 1, 1);
						const latest = res.data?.data?.[0];
						return latest ? ([conversation.id, latest] as const) : null;
					} catch {
						return null;
					}
				}),
			);
			const previews: Record<string, ChatMessage> = {};
			for (const entry of recentEntries) {
				if (entry) previews[entry[0]] = entry[1];
			}
			setLastMessages(previews);
			lastMessagesRef.current = previews;

			if (!activeIdRef.current && conversationList[0]) {
				await selectConversation(conversationList[0].id);
			}
		} catch (err) {
			setError(err instanceof Error ? err.message : "Failed to load chats");
		} finally {
			setLoadingConversations(false);
		}
	}, [selectConversation]);

	useEffect(() => {
		void loadConversations();
	}, [loadConversations]);

	useEffect(() => {
		const onFocus = () => {
			void loadConversations();
		};
		window.addEventListener("focus", onFocus);
		return () => window.removeEventListener("focus", onFocus);
	}, [loadConversations]);

	useEffect(() => {
		const socket = getSocket();
		const onConnect = () => setConnected(true);
		const onDisconnect = () => setConnected(false);
		const onCreate = (message: ChatMessage | null | undefined) => {
			if (message) upsertMessage(message);
		};
		const onUpdate = (message: ChatMessage | null | undefined) => {
			if (message) upsertMessage(message);
		};
		const onDelete = (payload: { id?: string } | null | undefined) => {
			if (payload?.id) removeMessage(payload.id);
		};
		const onUsersChanged = () => {
			void loadUsers().catch(() => undefined);
		};

		socket.on("connect", onConnect);
		socket.on("disconnect", onDisconnect);
		socket.on("message:created", onCreate);
		socket.on("message:updated", onUpdate);
		socket.on("message:deleted", onDelete);
		socket.on("user:created", onUsersChanged);
		socket.on("user:updated", onUsersChanged);
		socket.on("user:deleted", onUsersChanged);

		return () => {
			socket.off("connect", onConnect);
			socket.off("disconnect", onDisconnect);
			socket.off("message:created", onCreate);
			socket.off("message:updated", onUpdate);
			socket.off("message:deleted", onDelete);
			socket.off("user:created", onUsersChanged);
			socket.off("user:updated", onUsersChanged);
			socket.off("user:deleted", onUsersChanged);
			disconnectSocket();
		};
	}, [loadUsers, removeMessage, upsertMessage]);

	const usersById = useMemo(() => {
		const map: Record<string, ChatUser> = {};
		for (const user of users) map[user.id] = user;
		if (currentUser?.id) {
			map[currentUser.id] = {
				id: currentUser.id,
				name: currentUser.name ?? "You",
				email: currentUser.email ?? "",
				image: currentUser.image ?? null,
				status: currentUser.status ?? true,
				last_seen_at: currentUser.last_seen_at ?? null,
			};
		}
		return map;
	}, [users, currentUser]);

	const blockedUserIds = useMemo(
		() => blocks.map((block) => block.user_id),
		[blocks],
	);

	const peerForConversation = useCallback(
		(conversation: Conversation) => {
			const myId = currentUserRef.current?.id;
			const peerId =
				conversation.user_one_id === myId
					? conversation.user_two_id
					: conversation.user_one_id;
			return usersById[peerId] ?? null;
		},
		[usersById],
	);

	const activeConversation = useMemo(
		() => conversations.find((c) => c.id === activeConversationId) ?? null,
		[conversations, activeConversationId],
	);

	const activePeer = activeConversation
		? peerForConversation(activeConversation)
		: null;

	const startConversation = useCallback(
		async (peerId: string) => {
			const myId = currentUserRef.current?.id;
			if (!myId || peerId === myId) return;
			setError("");
			try {
				let target = conversationsRef.current.find(
					(c) =>
						(c.user_one_id === myId && c.user_two_id === peerId) ||
						(c.user_two_id === myId && c.user_one_id === peerId),
				);
				if (!target) {
					try {
						const res = await chatApi.createConversation(myId, peerId);
						if (res.data) target = res.data;
					} catch (err) {
						const existing = (err as { data?: Conversation }).data;
						if (existing?.id) {
							target = existing;
						} else {
							await loadConversations();
							target = conversationsRef.current.find(
								(c) =>
									(c.user_one_id === myId && c.user_two_id === peerId) ||
									(c.user_two_id === myId && c.user_one_id === peerId),
							);
						}
					}
				}
				if (target) {
					setConversations((prev) =>
						sortConversations(
							prev.some((c) => c.id === target?.id)
								? prev
								: [target as Conversation, ...prev],
						),
					);
					conversationsRef.current = conversationsRef.current.some(
						(c) => c.id === target?.id,
					)
						? conversationsRef.current
						: [target, ...conversationsRef.current];
					await selectConversation(target.id);
				}
			} catch (err) {
				setError(err instanceof Error ? err.message : "Failed to start chat");
			}
		},
		[loadConversations, selectConversation],
	);

	const deleteConversation = useCallback(
		async (id: string) => {
			setError("");
			try {
				await chatApi.deleteConversation(id);
				const remaining = conversationsRef.current.filter((c) => c.id !== id);
				conversationsRef.current = remaining;
				setConversations(remaining);
				setLastMessages((prev) => {
					const next = { ...prev };
					delete next[id];
					return next;
				});
				if (activeIdRef.current === id) {
					await selectConversation(remaining[0]?.id ?? null);
				}
			} catch (err) {
				setError(err instanceof Error ? err.message : "Failed to delete chat");
			}
		},
		[selectConversation],
	);

	const sendMessage = useCallback(
		async (text: string, replyToId?: string | null) => {
			const trimmed = text.trim();
			const conversationId = activeIdRef.current;
			const senderId = currentUserRef.current?.id;
			if (!trimmed || !conversationId || !senderId) return;
			setError("");
			try {
				const res = await chatApi.createMessage({
					conversation_id: conversationId,
					sender_id: senderId,
					message: trimmed,
					reply_to_id: replyToId ?? null,
				});
				if (res.data) upsertMessage(res.data);
			} catch (err) {
				setError(err instanceof Error ? err.message : "Failed to send message");
				throw err;
			}
		},
		[upsertMessage],
	);

	const editMessage = useCallback(
		async (id: string, text: string) => {
			const trimmed = text.trim();
			if (!trimmed) return;
			setError("");
			try {
				const res = await chatApi.updateMessage(id, { message: trimmed });
				if (res.data) upsertMessage(res.data);
			} catch (err) {
				setError(err instanceof Error ? err.message : "Failed to edit message");
				throw err;
			}
		},
		[upsertMessage],
	);

	const deleteMessage = useCallback(
		async (id: string) => {
			setError("");
			try {
				await chatApi.deleteMessage(id);
				removeMessage(id);
			} catch (err) {
				setError(
					err instanceof Error ? err.message : "Failed to delete message",
				);
			}
		},
		[removeMessage],
	);

	const blockUser = useCallback(
		async (peerId: string) => {
			const blockerId = currentUserRef.current?.id;
			if (!blockerId || blockerId === peerId) {
				throw new Error("Cannot block this user.");
			}
			setError("");
			try {
				const res = await chatApi.createBlock(blockerId, peerId);
				if (res.data) {
					const created = res.data as Userblock;
					setBlocks((prev) =>
						prev.some((block) => block.id === created.id)
							? prev
							: sortByNewest([created, ...prev]),
					);
				} else {
					await loadBlocks();
				}
			} catch (err) {
				setError(err instanceof Error ? err.message : "Failed to block user");
				throw err;
			}
		},
		[loadBlocks],
	);

	const unblockUser = useCallback(async (blockId: string) => {
		setError("");
		try {
			await chatApi.deleteBlock(blockId);
			setBlocks((prev) => prev.filter((block) => block.id !== blockId));
		} catch (err) {
			setError(err instanceof Error ? err.message : "Failed to unblock user");
			throw err;
		}
	}, []);

	const loadOlderMessages = useCallback(async (): Promise<ChatMessage[]> => {
		const id = activeIdRef.current;
		if (!id || messagePageRef.current >= messageLastPageRef.current) {
			return [];
		}
		const nextPage = messagePageRef.current + 1;
		try {
			const res = await chatApi.listMessages(id, nextPage, 50);
			if (activeIdRef.current !== id) return [];
			const older = res.data?.data ?? [];
			setMessages((prev) => {
				const seen = new Set(prev.map((item) => item.id));
				return sortMessages([
					...older.filter((item) => !seen.has(item.id)),
					...prev,
				]);
			});
			const currentPage = res.data?.current_page ?? nextPage;
			const lastPage = res.data?.last_page ?? messageLastPageRef.current;
			messagePageRef.current = currentPage;
			messageLastPageRef.current = lastPage;
			setMessagePage(currentPage);
			setMessageLastPage(lastPage);
			return older;
		} catch (err) {
			setError(
				err instanceof Error ? err.message : "Failed to load older messages",
			);
			return [];
		}
	}, []);

	const refresh = useCallback(async () => {
		await loadConversations();
	}, [loadConversations]);

	const clearError = useCallback(() => setError(""), []);

	return (
		<ChatContext.Provider
			value={{
				currentUser,
				users,
				usersById,
				conversations,
				activeConversationId,
				activeConversation,
				activePeer,
				selectConversation,
				messages,
				lastMessages,
				loadingMessages,
				loadingConversations,
				hasMoreMessages: messagePage < messageLastPage,
				loadOlderMessages,
				blocks,
				blockedUserIds,
				connected,
				error,
				clearError,
				startConversation,
				deleteConversation,
				sendMessage,
				editMessage,
				deleteMessage,
				blockUser,
				unblockUser,
				refresh,
				peerForConversation,
			}}
		>
			{children}
		</ChatContext.Provider>
	);
}

export function useChat() {
	const context = useContext(ChatContext);
	if (!context) throw new Error("useChat must be used inside ChatProvider");
	return context;
}
