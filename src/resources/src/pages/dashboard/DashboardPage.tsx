import {
	type KeyboardEvent,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";

import Avatar from "@/components/Avatar";
import BlockActionButton from "@/components/BlockActionButton";
import { useChat } from "@/context/ChatContext";
import type { ChatMessage } from "@/lib/chat";
import { formatDay, formatTime } from "@/lib/format";

function snippet(text: string, maxLength = 120) {
	const compact = text.replace(/\s+/g, " ").trim();
	return compact.length > maxLength
		? `${compact.slice(0, maxLength).trimEnd()}...`
		: compact;
}

export default function DashboardPage() {
	const {
		currentUser,
		activeConversation,
		activePeer,
		messages,
		loadingMessages,
		hasMoreMessages,
		loadOlderMessages,
		blockedUserIds,
		error,
		clearError,
		sendMessage,
		editMessage,
		deleteMessage,
		blocks,
	} = useChat();

	const [draft, setDraft] = useState("");
	const [sending, setSending] = useState(false);
	const [editingId, setEditingId] = useState<string | null>(null);
	const [editText, setEditText] = useState("");
	const [savingEdit, setSavingEdit] = useState(false);
	const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
	const [highlightedId, setHighlightedId] = useState<string | null>(null);
	const [jumpHint, setJumpHint] = useState("");
	const [jumping, setJumping] = useState(false);

	const scrollRef = useRef<HTMLDivElement | null>(null);
	const composerRef = useRef<HTMLTextAreaElement | null>(null);
	const scrollSnapshot = useRef<{ height: number; top: number } | null>(null);
	const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const hintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const lastMessageId = messages[messages.length - 1]?.id ?? null;

	const isBlocked = !!activePeer && blockedUserIds.includes(activePeer.id);
	const activeBlock = blocks.find(
		(block) =>
			block.blocker_user_id === currentUser?.id &&
			block.user_id === activePeer?.id,
	);

	useLayoutEffect(() => {
		const el = scrollRef.current;
		if (!el) return;
		if (scrollSnapshot.current) {
			el.scrollTop += el.scrollHeight - scrollSnapshot.current.height;
			scrollSnapshot.current = null;
			return;
		}
		if (!activeConversation?.id || !lastMessageId) return;
		el.scrollTop = el.scrollHeight;
	}, [lastMessageId, activeConversation?.id]);

	useEffect(() => {
		if (!activeConversation?.id) return;
		setDraft("");
		setEditingId(null);
		setEditText("");
		setReplyingTo(null);
		setHighlightedId(null);
		setJumpHint("");
		clearError();
	}, [activeConversation?.id, clearError]);

	useEffect(() => {
		return () => {
			if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
			if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
		};
	}, []);

	const handleLoadOlder = async () => {
		const el = scrollRef.current;
		if (el) {
			scrollSnapshot.current = {
				height: el.scrollHeight,
				top: el.scrollTop,
			};
		}
		await loadOlderMessages();
	};

	const handleSend = async () => {
		const text = draft.trim();
		if (!text || sending || isBlocked || !activeConversation) return;
		const replyToId = replyingTo?.id ?? null;
		setSending(true);
		clearError();
		try {
			await sendMessage(text, replyToId);
			setDraft("");
			setReplyingTo(null);
		} catch {
			// error shown by context
		} finally {
			setSending(false);
		}
	};

	const handleComposerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
		if (e.key === "Enter" && !e.shiftKey) {
			e.preventDefault();
			void handleSend();
		}
		if (e.key === "Escape" && replyingTo) {
			setReplyingTo(null);
		}
	};

	const startReply = (message: ChatMessage) => {
		setReplyingTo(message);
		setEditingId(null);
		setEditText("");
		composerRef.current?.focus();
	};

	const focusMessage = (targetId: string) => {
		const el = document.getElementById(`chat-msg-${targetId}`);
		if (!el) return false;
		el.scrollIntoView({ behavior: "smooth", block: "center" });
		setHighlightedId(targetId);
		if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
		highlightTimerRef.current = setTimeout(() => setHighlightedId(null), 1800);
		return true;
	};

	const handleJumpToQuote = async (targetId?: string | null) => {
		if (!targetId || jumping) return;
		if (focusMessage(targetId)) return;

		setJumping(true);
		try {
			for (let attempt = 0; attempt < 10; attempt++) {
				const older = await loadOlderMessages();
				if (older.length === 0) break;
				await new Promise<void>((resolve) => {
					setTimeout(resolve, 60);
				});
				if (focusMessage(targetId)) return;
			}
			setJumpHint("Original message not found in loaded history.");
			if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
			hintTimerRef.current = setTimeout(() => setJumpHint(""), 3500);
		} finally {
			setJumping(false);
		}
	};

	const startEdit = (id: string, text: string) => {
		setEditingId(id);
		setEditText(text);
	};

	const saveEdit = async (id: string) => {
		if (!editText.trim() || savingEdit) return;
		setSavingEdit(true);
		try {
			await editMessage(id, editText);
			setEditingId(null);
			setEditText("");
		} catch {
			// error shown by context
		} finally {
			setSavingEdit(false);
		}
	};

	if (!activeConversation) {
		return (
			<div className="chat-welcome">
				<div className="chat-welcome-icon">
					<i className="bi bi-chat-dots" />
				</div>
				<h4 className="fw-semibold mt-3 mb-1">Welcome to Chatter</h4>
				<p className="text-secondary mb-0">
					Select a conversation or start a new one to begin chatting.
				</p>
			</div>
		);
	}

	return (
		<div className="chat-window">
			<div className="chat-messages" ref={scrollRef}>
				{hasMoreMessages && (
					<div className="text-center my-3">
						<button
							type="button"
							className="btn btn-sm btn-light border rounded-pill px-3"
							onClick={() => void handleLoadOlder()}
						>
							Load earlier messages
						</button>
					</div>
				)}

				{loadingMessages ? (
					<div className="chat-empty-small py-5">Loading messages...</div>
				) : messages.length === 0 ? (
					<div className="chat-empty-small py-5">
						<i className="bi bi-chat-square-dots d-block mb-2 fs-3" />
						No messages yet. Say hello to {activePeer?.name ?? "your friend"}!
					</div>
				) : (
					messages.map((message, index) => {
						const mine = message.sender_id === currentUser?.id;
						const prev = messages[index - 1];
						const day = formatDay(message.createdAt);
						const showDay = !prev || formatDay(prev.createdAt) !== day;
						return (
							<div key={message.id}>
								{showDay && (
									<div className="chat-day-divider">
										<span>{day}</span>
									</div>
								)}
								<div
									id={`chat-msg-${message.id}`}
									className={`chat-message-row ${mine ? "mine" : "theirs"} ${highlightedId === message.id ? "highlighted" : ""}`}
								>
									{!mine && (
										<Avatar
											id={activePeer?.id}
											name={activePeer?.name}
											image={activePeer?.image}
											size={30}
										/>
									)}
									<div className="chat-bubble-wrap">
										<div className={`chat-bubble ${mine ? "mine" : "theirs"}`}>
											{message.reply_to_id && (
												<button
													type="button"
													className={`chat-quote ${mine ? "mine" : "theirs"}`}
													onClick={() => {
														if (message.reply_to) {
															void handleJumpToQuote(message.reply_to.id);
														}
													}}
													title={
														message.reply_to
															? "Jump to original message"
															: "Original message deleted"
													}
												>
													<span className="chat-quote-author">
														{message.reply_to
															? message.reply_to.sender_id === currentUser?.id
																? "You"
																: message.reply_to.sender_name
															: "Deleted message"}
													</span>
													<span className="chat-quote-text">
														{message.reply_to
															? snippet(message.reply_to.message, 140)
															: "This message was deleted"}
													</span>
												</button>
											)}
											{editingId === message.id ? (
												<div className="chat-edit-box">
													<textarea
														className="form-control form-control-sm"
														rows={2}
														value={editText}
														maxLength={5000}
														onChange={(e) => setEditText(e.target.value)}
													/>
													<div className="d-flex justify-content-end gap-2 mt-2">
														<button
															type="button"
															className="btn btn-sm btn-light border"
															onClick={() => setEditingId(null)}
														>
															Cancel
														</button>
														<button
															type="button"
															className="btn btn-sm btn-primary"
															disabled={savingEdit || !editText.trim()}
															onClick={() => void saveEdit(message.id)}
														>
															{savingEdit ? "Saving..." : "Save"}
														</button>
													</div>
												</div>
											) : (
												<>
													<div className="chat-bubble-text">
														{message.message}
													</div>
													<div className="chat-bubble-meta">
														<span>{formatTime(message.createdAt)}</span>
														{mine && (
															<i
																className={`bi ${message.read_at ? "bi-check2-all text-primary" : message.delivered_at ? "bi-check2-all" : "bi-check2"}`}
															/>
														)}
													</div>
												</>
											)}
										</div>
										{editingId !== message.id && (
											<div
												className={`chat-message-actions ${replyingTo?.id === message.id ? "visible" : ""}`}
											>
												<button
													type="button"
													className={
														replyingTo?.id === message.id ? "active" : ""
													}
													title="Reply to message"
													aria-label="Reply to message"
													onClick={() => startReply(message)}
												>
													<i className="bi bi-reply" />
												</button>
												{mine && (
													<>
														<button
															type="button"
															title="Edit message"
															aria-label="Edit message"
															onClick={() =>
																startEdit(message.id, message.message)
															}
														>
															<i className="bi bi-pencil" />
														</button>
														<button
															type="button"
															title="Delete message"
															aria-label="Delete message"
															onClick={() => void deleteMessage(message.id)}
														>
															<i className="bi bi-trash3" />
														</button>
													</>
												)}
											</div>
										)}
									</div>
								</div>
							</div>
						);
					})
				)}
			</div>

			{jumpHint && (
				<div className="chat-jump-hint" role="status">
					<i className="bi bi-info-circle me-2" />
					{jumpHint}
				</div>
			)}

			{isBlocked ? (
				<div className="chat-blocked-notice">
					<i className="bi bi-shield-slash me-2" />
					<span>You blocked {activePeer?.name ?? "this user"}</span>
					{activeBlock && (
						<BlockActionButton
							mode="unblock"
							blockId={activeBlock.id}
							peerId={activePeer?.id}
							userName={activePeer?.name}
							className="btn btn-sm btn-outline-primary ms-3"
						>
							Unblock
						</BlockActionButton>
					)}
				</div>
			) : (
				<div className="chat-composer">
					{replyingTo && (
						<div className="chat-reply-bar">
							<i className="bi bi-reply-fill chat-reply-bar-icon" />
							<div className="flex-grow-1 min-w-0">
								<div className="chat-reply-bar-name">
									Replying to{" "}
									{replyingTo.sender_id === currentUser?.id
										? "You"
										: (activePeer?.name ?? "User")}
								</div>
								<div className="chat-reply-bar-text">
									{snippet(replyingTo.message, 140)}
								</div>
							</div>
							<button
								type="button"
								className="chat-icon-btn flex-shrink-0"
								aria-label="Cancel reply"
								title="Cancel reply"
								onClick={() => setReplyingTo(null)}
								disabled={sending}
							>
								<i className="bi bi-x-lg" />
							</button>
						</div>
					)}
					{error && (
						<div className="chat-composer-error">
							<i className="bi bi-exclamation-circle me-2" />
							{error}
						</div>
					)}
					<textarea
						ref={composerRef}
						className="chat-composer-input"
						rows={1}
						value={draft}
						maxLength={5000}
						placeholder={`Message ${activePeer?.name ?? ""}`}
						onChange={(e) => setDraft(e.target.value)}
						onKeyDown={handleComposerKeyDown}
					/>
					<button
						type="button"
						className="chat-send-btn"
						disabled={!draft.trim() || sending}
						aria-label="Send message"
						title="Send message"
						onClick={() => void handleSend()}
					>
						<i className="bi bi-send-fill" />
					</button>
				</div>
			)}
		</div>
	);
}
