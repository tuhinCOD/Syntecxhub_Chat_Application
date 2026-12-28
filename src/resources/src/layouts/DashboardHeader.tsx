import { type ChangeEvent, type FormEvent, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import Avatar from "@/components/Avatar";
import BlockActionButton from "@/components/BlockActionButton";
import ChatModal from "@/components/ChatModal";
import { useChat } from "@/context/ChatContext";
import {
	type ApiError,
	getAuthUser,
	getCurrentUser,
	logout,
	subscribeAuth,
	syncUser,
} from "@/lib/auth";
import { chatApi } from "@/lib/chat";
import { formatLastSeen } from "@/lib/format";

export default function DashboardHeader() {
	const navigate = useNavigate();
	const {
		currentUser,
		activeConversation,
		activePeer,
		blocks,
		blockedUserIds,
		selectConversation,
		deleteConversation,
	} = useChat();

	const [user, setUser] = useState(getAuthUser());
	const [showProfile, setShowProfile] = useState(false);
	const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
	const [name, setName] = useState("");
	const [imageFile, setImageFile] = useState<File | null>(null);
	const [previewUrl, setPreviewUrl] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState("");
	const [success, setSuccess] = useState("");

	useEffect(() => {
		const sync = (u: typeof user) => {
			setUser(u);
			setName(u?.name ?? "");
		};
		sync(getAuthUser());
		const unsubscribe = subscribeAuth(setUser);
		getCurrentUser().then((u) => {
			if (u) {
				syncUser(u);
				sync(u);
			}
		});
		return unsubscribe;
	}, []);

	useEffect(() => {
		if (!imageFile) {
			setPreviewUrl(null);
			return;
		}
		const url = URL.createObjectURL(imageFile);
		setPreviewUrl(url);
		return () => URL.revokeObjectURL(url);
	}, [imageFile]);

	const activeBlock = blocks.find(
		(block) =>
			block.blocker_user_id === currentUser?.id &&
			block.user_id === activePeer?.id,
	);
	const isBlocked = !!activePeer && blockedUserIds.includes(activePeer.id);

	const openProfile = () => {
		setName(user?.name ?? "");
		setImageFile(null);
		setError("");
		setSuccess("");
		setShowProfile(true);
	};

	const closeProfile = () => {
		if (saving) return;
		setImageFile(null);
		setShowProfile(false);
	};

	const handleImageChange = (e: ChangeEvent<HTMLInputElement>) => {
		const file = e.target.files?.[0] ?? null;
		e.target.value = "";
		setError("");
		if (!file) return;
		if (!file.type.startsWith("image/")) {
			setError("Please choose a valid image file.");
			return;
		}
		if (file.size > 5 * 1024 * 1024) {
			setError("Image must be smaller than 5 MB.");
			return;
		}
		setImageFile(file);
	};

	const handleLogout = async () => {
		await logout();
		navigate("/login");
	};

	const handleSave = async (e: FormEvent) => {
		e.preventDefault();
		const trimmed = name.trim();
		const userId = user?.id ?? currentUser?.id;
		if (!userId) {
			setError("Unable to load your account. Please refresh and try again.");
			return;
		}
		if (trimmed.length < 2) {
			setError("Name must be at least 2 characters.");
			return;
		}
		setSaving(true);
		setError("");
		setSuccess("");
		try {
			const res = await chatApi.updateUser(userId, {
				name: trimmed,
				image: imageFile,
			});
			if (res.data) syncUser(res.data);
			setSuccess("Profile updated.");
			setTimeout(() => {
				setImageFile(null);
				setShowProfile(false);
			}, 500);
		} catch (err) {
			const apiError = err as ApiError;
			setError(
				apiError.errors?.name?.[0] ||
					apiError.errors?.image?.[0] ||
					apiError.message,
			);
		} finally {
			setSaving(false);
		}
	};

	return (
		<>
			<header className="chat-header">
				<button
					type="button"
					className="chat-icon-btn chat-back-btn"
					aria-label="Back to conversations"
					onClick={() => void selectConversation(null)}
				>
					<i className="bi bi-arrow-left" />
				</button>

				{activePeer ? (
					<>
						<Avatar
							id={activePeer.id}
							name={activePeer.name}
							image={activePeer.image}
							size={42}
							online={formatLastSeen(activePeer.last_seen_at) === "Online"}
						/>
						<div className="flex-grow-1 min-w-0 ms-3">
							<div className="fw-semibold text-truncate">{activePeer.name}</div>
							<div className="chat-header-subtitle text-truncate">
								{isBlocked
									? "Blocked"
									: formatLastSeen(activePeer.last_seen_at)}
							</div>
						</div>
						<div className="d-flex align-items-center gap-1">
							{activeBlock ? (
								<BlockActionButton
									mode="unblock"
									blockId={activeBlock.id}
									peerId={activePeer.id}
									userName={activePeer.name}
									className="chat-icon-btn"
									title="Unblock user"
								>
									<i className="bi bi-shield-check" />
								</BlockActionButton>
							) : (
								<BlockActionButton
									mode="block"
									peerId={activePeer.id}
									userName={activePeer.name}
									className="chat-icon-btn"
									title="Block user"
								>
									<i className="bi bi-shield-slash" />
								</BlockActionButton>
							)}
							<button
								type="button"
								className="chat-icon-btn"
								title="Delete conversation"
								aria-label="Delete conversation"
								onClick={() => setShowDeleteConfirm(true)}
							>
								<i className="bi bi-trash3" />
							</button>
						</div>
					</>
				) : (
					<div className="fw-semibold text-secondary">Chats</div>
				)}

				<div className="dropdown ms-2">
					<button
						type="button"
						className="chat-icon-btn"
						id="chatAccountMenu"
						data-bs-toggle="dropdown"
						aria-expanded="false"
						aria-label="Account menu"
					>
						<i className="bi bi-three-dots-vertical" />
					</button>
					<ul
						className="dropdown-menu dropdown-menu-end shadow border-0 rounded-3 py-1"
						aria-labelledby="chatAccountMenu"
					>
						<li>
							<button
								type="button"
								className="dropdown-item small py-2"
								onClick={openProfile}
							>
								<i className="bi bi-person me-2" /> Profile
							</button>
						</li>
						<li>
							<Link className="dropdown-item small py-2" to="/resetpass">
								<i className="bi bi-key me-2" /> Change password
							</Link>
						</li>
						<li>
							<hr className="dropdown-divider my-1" />
						</li>
						<li>
							<button
								type="button"
								className="dropdown-item small py-2 text-danger"
								onClick={() => void handleLogout()}
							>
								<i className="bi bi-box-arrow-right me-2" /> Logout
							</button>
						</li>
					</ul>
				</div>
			</header>

			{showProfile && (
				<ChatModal title="My Profile" size="sm" onClose={closeProfile}>
					<form onSubmit={handleSave}>
						<div className="chat-modal-body">
							<div className="profile-avatar-upload mb-3">
								<label
									htmlFor="profile-image-input"
									className="profile-avatar-picker"
									title="Change profile photo"
								>
									<Avatar
										id={user?.id}
										name={name || user?.name}
										image={previewUrl ?? user?.image ?? null}
										size={88}
									/>
									<span className="profile-avatar-badge">
										<i className="bi bi-camera-fill" />
									</span>
								</label>
								<input
									id="profile-image-input"
									type="file"
									accept="image/*"
									className="visually-hidden"
									onChange={handleImageChange}
								/>
								<div className="d-flex align-items-center justify-content-center gap-2 mt-2">
									<label
										htmlFor="profile-image-input"
										className="btn btn-sm btn-outline-primary mb-0"
									>
										<i className="bi bi-image me-1" />
										{imageFile ? "Change photo" : "Upload photo"}
									</label>
								</div>
								<small className="text-secondary mt-1 text-truncate w-100 text-center">
									{imageFile ? imageFile.name : "JPG, PNG or GIF up to 5 MB"}
								</small>
							</div>
							{error && (
								<div className="alert alert-danger py-2 small mb-3">
									{error}
								</div>
							)}
							{success && (
								<div className="alert alert-success py-2 small mb-3">
									{success}
								</div>
							)}
							<div className="mb-3">
								<label
									htmlFor="profile-name"
									className="form-label small fw-semibold text-secondary"
								>
									Name
								</label>
								<input
									id="profile-name"
									type="text"
									className="form-control"
									value={name}
									onChange={(e) => setName(e.target.value)}
									maxLength={100}
									required
								/>
							</div>
							<div>
								<label
									htmlFor="profile-email"
									className="form-label small fw-semibold text-secondary"
								>
									Email
								</label>
								<input
									id="profile-email"
									type="email"
									className="form-control bg-light"
									value={user?.email ?? ""}
									disabled
									readOnly
								/>
							</div>
						</div>
						<div className="chat-modal-footer">
							<button
								type="button"
								className="btn btn-light border"
								onClick={closeProfile}
								disabled={saving}
							>
								Cancel
							</button>
							<button
								type="submit"
								className="btn btn-primary"
								disabled={saving}
							>
								{saving ? "Saving..." : "Save Changes"}
							</button>
						</div>
					</form>
				</ChatModal>
			)}

			{showDeleteConfirm && activeConversation && (
				<ChatModal
					title="Delete conversation?"
					size="sm"
					onClose={() => setShowDeleteConfirm(false)}
				>
					<div className="chat-modal-body text-secondary small">
						This removes the conversation with {activePeer?.name ?? "this user"}{" "}
						from your chat list.
					</div>
					<div className="chat-modal-footer">
						<button
							type="button"
							className="btn btn-light border"
							onClick={() => setShowDeleteConfirm(false)}
						>
							Cancel
						</button>
						<button
							type="button"
							className="btn btn-danger"
							onClick={() => {
								const id = activeConversation.id;
								setShowDeleteConfirm(false);
								void deleteConversation(id);
							}}
						>
							Delete
						</button>
					</div>
				</ChatModal>
			)}
		</>
	);
}
