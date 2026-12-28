import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import Avatar from "@/components/Avatar";
import BlockActionButton from "@/components/BlockActionButton";
import ChatModal from "@/components/ChatModal";
import { useChat } from "@/context/ChatContext";
import { logout } from "@/lib/auth";
import { type ChatUser, chatApi } from "@/lib/chat";
import { formatLastSeen, formatTime } from "@/lib/format";

export default function DashboardSidebar() {
	const navigate = useNavigate();
	const {
		currentUser,
		usersById,
		conversations,
		activeConversationId,
		selectConversation,
		lastMessages,
		loadingConversations,
		blocks,
		blockedUserIds,
		connected,
		error,
		startConversation,
		deleteConversation,
		refresh,
		peerForConversation,
	} = useChat();

	const [search, setSearch] = useState("");
	const [showNewChat, setShowNewChat] = useState(false);
	const [showBlocked, setShowBlocked] = useState(false);
	const [contactSearch, setContactSearch] = useState("");
	const [contacts, setContacts] = useState<ChatUser[]>([]);
	const [loadingContacts, setLoadingContacts] = useState(false);
	const [startingChatId, setStartingChatId] = useState<string | null>(null);
	const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

	useEffect(() => {
		if (!showNewChat) return;
		let active = true;
		setLoadingContacts(true);
		const timer = setTimeout(() => {
			chatApi
				.listUsers({ search: contactSearch.trim() })
				.then((res) => {
					if (active) setContacts(res.data?.data ?? []);
				})
				.catch(() => {
					if (active) setContacts([]);
				})
				.finally(() => {
					if (active) setLoadingContacts(false);
				});
		}, 200);
		return () => {
			active = false;
			clearTimeout(timer);
		};
	}, [showNewChat, contactSearch]);

	const filteredConversations = useMemo(() => {
		const term = search.trim().toLowerCase();
		if (!term) return conversations;
		return conversations.filter((conversation) => {
			const peer = peerForConversation(conversation);
			const preview = lastMessages[conversation.id]?.message ?? "";
			return (
				(peer?.name ?? "").toLowerCase().includes(term) ||
				(peer?.email ?? "").toLowerCase().includes(term) ||
				preview.toLowerCase().includes(term)
			);
		});
	}, [conversations, lastMessages, peerForConversation, search]);

	const myBlocks = useMemo(
		() => blocks.filter((block) => block.blocker_user_id === currentUser?.id),
		[blocks, currentUser?.id],
	);

	const selectableContacts = useMemo(
		() =>
			contacts.filter(
				(user) =>
					user.id !== currentUser?.id && !blockedUserIds.includes(user.id),
			),
		[blockedUserIds, contacts, currentUser?.id],
	);

	const handleStartChat = async (userId: string) => {
		setStartingChatId(userId);
		try {
			await startConversation(userId);
			setShowNewChat(false);
			setContactSearch("");
		} finally {
			setStartingChatId(null);
		}
	};

	const handleLogout = async () => {
		await logout();
		navigate("/login");
	};

	return (
		<aside className="chat-sidebar">
			<div className="chat-sidebar-brand">
				<div className="d-flex align-items-center gap-2">
					<span className="chat-brand-icon">
						<i className="bi bi-chat-dots-fill" />
					</span>
					<div>
						<div className="chat-brand-title">Chatter</div>
						<div className="chat-brand-subtitle">
							<span
								className={`chat-status-dot ${connected ? "online" : "offline"}`}
							/>
							{connected ? "Connected" : "Reconnecting..."}
						</div>
					</div>
				</div>
				<div className="d-flex gap-1">
					<button
						type="button"
						className="chat-icon-btn"
						title="Refresh"
						aria-label="Refresh chats"
						onClick={() => void refresh()}
					>
						<i className="bi bi-arrow-clockwise" />
					</button>
					<button
						type="button"
						className="chat-icon-btn"
						title="New chat"
						aria-label="New chat"
						onClick={() => {
							setContactSearch("");
							setShowNewChat(true);
						}}
					>
						<i className="bi bi-pencil-square" />
					</button>
				</div>
			</div>

			<div className="chat-sidebar-search">
				<i className="bi bi-search" />
				<input
					type="search"
					value={search}
					onChange={(e) => setSearch(e.target.value)}
					placeholder="Search conversations"
					aria-label="Search conversations"
				/>
			</div>

			<div className="chat-sidebar-section-label">
				<span>Messages</span>
				<span className="badge rounded-pill">{conversations.length}</span>
			</div>

			<div className="chat-conversation-list">
				{loadingConversations ? (
					<div className="chat-empty-small">Loading chats...</div>
				) : filteredConversations.length === 0 ? (
					<div className="chat-empty-small">
						<i className="bi bi-chat-square-dots d-block mb-2 fs-4" />
						{search ? "No matching conversations" : "No conversations yet"}
						{!search && (
							<button
								type="button"
								className="btn btn-sm btn-link mt-2"
								onClick={() => setShowNewChat(true)}
							>
								Start a chat
							</button>
						)}
					</div>
				) : (
					filteredConversations.map((conversation) => {
						const peer = peerForConversation(conversation);
						const last = lastMessages[conversation.id];
						const isActive = conversation.id === activeConversationId;
						const isUnread =
							!!last && !last.read_at && last.sender_id !== currentUser?.id;
						return (
							<div key={conversation.id} className="chat-conversation-row">
								<button
									type="button"
									className={`chat-conversation-item ${isActive ? "active" : ""} ${isUnread ? "unread" : ""}`}
									onClick={() => void selectConversation(conversation.id)}
								>
									<Avatar
										id={peer?.id}
										name={peer?.name}
										image={peer?.image}
										size={46}
										online={
											!!peer?.last_seen_at &&
											Date.now() - new Date(peer.last_seen_at).getTime() <
												2 * 60 * 1000
										}
									/>
									<div className="chat-conversation-body">
										<div className="d-flex justify-content-between align-items-center gap-2">
											<span className="chat-conversation-name text-truncate">
												{peer?.name ?? "Unknown user"}
											</span>
											<span className="chat-conversation-time flex-shrink-0">
												{formatTime(last?.createdAt ?? conversation.updatedAt)}
											</span>
										</div>
										<div className="d-flex justify-content-between align-items-center gap-2">
											<span className="chat-conversation-preview text-truncate">
												{last
													? `${last.sender_id === currentUser?.id ? "You: " : ""}${last.message}`
													: "No messages yet"}
											</span>
										</div>
									</div>
								</button>
								<button
									type="button"
									className="chat-item-delete"
									title="Delete conversation"
									aria-label="Delete conversation"
									onClick={() => setConfirmDeleteId(conversation.id)}
								>
									<i className="bi bi-trash3" />
								</button>
							</div>
						);
					})
				)}
			</div>

			<div className="chat-sidebar-footer">
				<button
					type="button"
					className="chat-sidebar-footer-btn"
					onClick={() => setShowBlocked(true)}
				>
					<i className="bi bi-shield-slash" />
					<span>Blocked users</span>
					<span className="badge rounded-pill ms-auto">{myBlocks.length}</span>
				</button>
				<div className="chat-current-user">
					<Avatar
						id={currentUser?.id}
						name={currentUser?.name}
						image={currentUser?.image}
						size={36}
						online={connected}
					/>
					<div className="flex-grow-1 min-w-0">
						<div className="text-truncate fw-semibold small">
							{currentUser?.name ?? "User"}
						</div>
						<div className="text-truncate chat-brand-subtitle">
							{currentUser?.email ?? ""}
						</div>
					</div>
					<button
						type="button"
						className="chat-icon-btn"
						title="Logout"
						aria-label="Logout"
						onClick={() => void handleLogout()}
					>
						<i className="bi bi-box-arrow-right" />
					</button>
				</div>
			</div>

			{error && (
				<div className="chat-toast-error">
					<i className="bi bi-exclamation-circle me-2" />
					{error}
				</div>
			)}

			{showNewChat && (
				<ChatModal
					title="New conversation"
					onClose={() => {
						setShowNewChat(false);
						setContactSearch("");
					}}
				>
					<div className="chat-modal-body">
						<div className="chat-sidebar-search mb-3">
							<i className="bi bi-search" />
							<input
								type="search"
								value={contactSearch}
								onChange={(e) => setContactSearch(e.target.value)}
								placeholder="Search people by name or email"
								aria-label="Search people"
							/>
						</div>
						{loadingContacts ? (
							<div className="chat-empty-small">Loading people...</div>
						) : selectableContacts.length === 0 ? (
							<div className="chat-empty-small">No users found</div>
						) : (
							<div className="chat-contact-list">
								{selectableContacts.map((user) => (
									<button
										type="button"
										key={user.id}
										className="chat-contact-item"
										disabled={startingChatId === user.id}
										onClick={() => void handleStartChat(user.id)}
									>
										<Avatar
											id={user.id}
											name={user.name}
											image={user.image}
											size={40}
										/>
										<div className="flex-grow-1 min-w-0 text-start">
											<div className="fw-semibold text-truncate small">
												{user.name}
											</div>
											<div className="chat-brand-subtitle text-truncate">
												{user.email} · {formatLastSeen(user.last_seen_at)}
											</div>
										</div>
										<i className="bi bi-chat-plus fs-5 text-primary" />
									</button>
								))}
							</div>
						)}
					</div>
				</ChatModal>
			)}

			{showBlocked && (
				<ChatModal title="Blocked users" onClose={() => setShowBlocked(false)}>
					<div className="chat-modal-body">
						{myBlocks.length === 0 ? (
							<div className="chat-empty-small">
								<i className="bi bi-shield-check d-block mb-2 fs-4" />
								You have not blocked anyone
							</div>
						) : (
							<div className="chat-contact-list">
								{myBlocks.map((block) => {
									const user = usersById[block.user_id];
									return (
										<div key={block.id} className="chat-contact-item">
											<Avatar
												id={user?.id ?? block.user_id}
												name={user?.name}
												image={user?.image}
												size={40}
											/>
											<div className="flex-grow-1 min-w-0">
												<div className="fw-semibold text-truncate small">
													{user?.name ?? "Unknown user"}
												</div>
												<div className="chat-brand-subtitle text-truncate">
													{user?.email ?? block.user_id}
												</div>
											</div>
											<BlockActionButton
												mode="unblock"
												blockId={block.id}
												peerId={block.user_id}
												userName={user?.name}
												className="btn btn-sm btn-outline-primary"
											>
												Unblock
											</BlockActionButton>
										</div>
									);
								})}
							</div>
						)}
					</div>
				</ChatModal>
			)}

			{confirmDeleteId && (
				<ChatModal
					title="Delete conversation?"
					size="sm"
					onClose={() => setConfirmDeleteId(null)}
				>
					<div className="chat-modal-body text-secondary small">
						This removes the conversation from your chat list.
					</div>
					<div className="chat-modal-footer">
						<button
							type="button"
							className="btn btn-light border"
							onClick={() => setConfirmDeleteId(null)}
						>
							Cancel
						</button>
						<button
							type="button"
							className="btn btn-danger"
							onClick={() => {
								const id = confirmDeleteId;
								setConfirmDeleteId(null);
								void deleteConversation(id);
							}}
						>
							Delete
						</button>
					</div>
				</ChatModal>
			)}
		</aside>
	);
}
