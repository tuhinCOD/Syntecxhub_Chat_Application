import { type ReactNode, useEffect, useState } from "react";

import ChatModal from "@/components/ChatModal";
import { useChat } from "@/context/ChatContext";

type BlockActionButtonProps = {
	mode: "block" | "unblock";
	peerId?: string;
	blockId?: string;
	userName?: string;
	className?: string;
	title?: string;
	ariaLabel?: string;
	children: ReactNode;
};

export default function BlockActionButton({
	mode,
	peerId,
	blockId,
	userName,
	className = "",
	title,
	ariaLabel,
	children,
}: BlockActionButtonProps) {
	const { blockUser, unblockUser, usersById } = useChat();
	const [showConfirm, setShowConfirm] = useState(false);
	const [processing, setProcessing] = useState(false);
	const [error, setError] = useState("");
	const [notice, setNotice] = useState<{
		type: "success" | "danger";
		text: string;
	} | null>(null);

	const displayName =
		userName || (peerId && usersById[peerId]?.name) || "this user";
	const isBlock = mode === "block";

	useEffect(() => {
		if (!notice) return;
		const timer = setTimeout(() => setNotice(null), 4000);
		return () => clearTimeout(timer);
	}, [notice]);

	const openConfirm = () => {
		setError("");
		setNotice(null);
		setShowConfirm(true);
	};

	const closeConfirm = () => {
		if (!processing) setShowConfirm(false);
	};

	const handleConfirm = async () => {
		setProcessing(true);
		setError("");
		try {
			if (isBlock) {
				if (!peerId) throw new Error("User is unavailable.");
				await blockUser(peerId);
			} else {
				if (!blockId) throw new Error("Block entry is unavailable.");
				await unblockUser(blockId);
			}
			setShowConfirm(false);
			setNotice({
				type: "success",
				text: isBlock
					? `You blocked ${displayName}.`
					: `You unblocked ${displayName}.`,
			});
		} catch (err) {
			const message =
				err instanceof Error
					? err.message
					: isBlock
						? "Failed to block user"
						: "Failed to unblock user";
			setError(message);
			setNotice({ type: "danger", text: message });
		} finally {
			setProcessing(false);
		}
	};

	return (
		<>
			<button
				type="button"
				className={className}
				title={title}
				aria-label={ariaLabel ?? title}
				onClick={openConfirm}
			>
				{children}
			</button>

			{showConfirm && (
				<ChatModal
					title={isBlock ? `Block ${displayName}?` : `Unblock ${displayName}?`}
					size="sm"
					onClose={closeConfirm}
				>
					<div className="chat-modal-body">
						<div className="d-flex align-items-start gap-3">
							<i
								className={`bi ${isBlock ? "bi-shield-slash text-danger" : "bi-shield-check text-primary"} fs-3`}
							/>
							<div className="small text-secondary">
								{isBlock
									? `Are you sure you want to block ${displayName}? They will be added to your Blocked users list.`
									: `Are you sure you want to unblock ${displayName}? They will be removed from your Blocked users list.`}
							</div>
						</div>
						{error && (
							<div className="alert alert-danger py-2 small mt-3 mb-0">
								{error}
							</div>
						)}
					</div>
					<div className="chat-modal-footer">
						<button
							type="button"
							className="btn btn-light border"
							onClick={closeConfirm}
							disabled={processing}
						>
							Cancel
						</button>
						<button
							type="button"
							className={`btn ${isBlock ? "btn-danger" : "btn-primary"}`}
							onClick={() => void handleConfirm()}
							disabled={processing}
						>
							{processing
								? isBlock
									? "Blocking..."
									: "Unblocking..."
								: isBlock
									? "Block"
									: "Unblock"}
						</button>
					</div>
				</ChatModal>
			)}

			{notice && (
				<div
					className={`chat-action-alert ${notice.type === "success" ? "success" : "danger"}`}
					role="alert"
				>
					<i
						className={`bi ${notice.type === "success" ? "bi-check-circle-fill" : "bi-exclamation-triangle-fill"} me-2`}
					/>
					<span>{notice.text}</span>
					<button
						type="button"
						className="chat-action-alert-close"
						aria-label="Close alert"
						onClick={() => setNotice(null)}
					>
						<i className="bi bi-x-lg" />
					</button>
				</div>
			)}
		</>
	);
}
