import type { ReactNode } from "react";

type ChatModalProps = {
	title: string;
	onClose?: () => void;
	size?: "sm" | "md";
	children: ReactNode;
};

export default function ChatModal({
	title,
	onClose,
	size = "md",
	children,
}: ChatModalProps) {
	return (
		<div className="chat-modal-layer">
			{onClose && (
				<button
					type="button"
					className="chat-modal-backdrop"
					aria-label="Close dialog"
					onClick={onClose}
				/>
			)}
			<div
				className={`chat-modal ${size === "sm" ? "chat-modal-sm" : ""}`}
				role="dialog"
				aria-modal="true"
				aria-label={title}
			>
				<div className="chat-modal-header">
					<h5 className="mb-0 fw-semibold">{title}</h5>
					{onClose && (
						<button
							type="button"
							className="btn-close"
							aria-label="Close"
							onClick={onClose}
						/>
					)}
				</div>
				{children}
			</div>
		</div>
	);
}
