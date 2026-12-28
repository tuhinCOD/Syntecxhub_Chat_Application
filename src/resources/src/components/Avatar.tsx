import { avatarUrl, getAvatarColor, getInitials } from "@/lib/format";

type AvatarProps = {
	id?: string;
	name?: string;
	image?: string | null;
	size?: number;
	online?: boolean;
};

export default function Avatar({
	id,
	name,
	image,
	size = 44,
	online = false,
}: AvatarProps) {
	const src = avatarUrl(image);
	return (
		<span
			className="chat-avatar position-relative flex-shrink-0"
			style={{
				width: size,
				height: size,
				backgroundColor: src ? undefined : getAvatarColor(id),
				fontSize: Math.max(12, Math.round(size * 0.36)),
			}}
		>
			{src ? <img src={src} alt={name ?? "User"} /> : getInitials(name)}
			{online && <span className="chat-avatar-online" />}
		</span>
	);
}
