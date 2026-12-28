export function getInitials(name: string | undefined) {
	const parts = (name ?? "?").trim().split(/\s+/).filter(Boolean);
	if (parts.length === 0) return "?";
	if (parts.length === 1) return (parts[0] ?? "").slice(0, 2).toUpperCase();
	return `${(parts[0] ?? "").charAt(0)}${(parts[parts.length - 1] ?? "").charAt(0)}`.toUpperCase();
}

export function getAvatarColor(id: string | undefined) {
	const colors = [
		"#6366f1",
		"#0ea5e9",
		"#10b981",
		"#f59e0b",
		"#ef4444",
		"#8b5cf6",
		"#ec4899",
		"#14b8a6",
	];
	let hash = 0;
	for (const char of id ?? "") {
		hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
	}
	return colors[hash % colors.length] ?? colors[0];
}

export function formatTime(value: string | null | undefined) {
	if (!value) return "";
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return "";
	const today = new Date();
	const sameDay =
		date.getFullYear() === today.getFullYear() &&
		date.getMonth() === today.getMonth() &&
		date.getDate() === today.getDate();
	return date.toLocaleTimeString([], {
		hour: "2-digit",
		minute: "2-digit",
		...(sameDay ? {} : { month: "short", day: "numeric" }),
	});
}

export function formatDay(value: string) {
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return "";
	const today = new Date();
	const yesterday = new Date(today);
	yesterday.setDate(today.getDate() - 1);
	const isSameDay = (a: Date, b: Date) =>
		a.getFullYear() === b.getFullYear() &&
		a.getMonth() === b.getMonth() &&
		a.getDate() === b.getDate();
	if (isSameDay(date, today)) return "Today";
	if (isSameDay(date, yesterday)) return "Yesterday";
	return date.toLocaleDateString([], {
		weekday: "short",
		month: "short",
		day: "numeric",
	});
}

export function formatLastSeen(value: string | null | undefined) {
	if (!value) return "Offline";
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return "Offline";
	const diffMinutes = Math.floor((Date.now() - date.getTime()) / 60000);
	if (diffMinutes < 2) return "Online";
	if (diffMinutes < 60) return `Last seen ${diffMinutes} min ago`;
	if (diffMinutes < 24 * 60)
		return `Last seen ${Math.floor(diffMinutes / 60)} hours ago`;
	return `Last seen ${date.toLocaleDateString()}`;
}

export function avatarUrl(image: string | null | undefined) {
	if (!image) return null;
	if (
		image.startsWith("http://") ||
		image.startsWith("https://") ||
		image.startsWith("blob:") ||
		image.startsWith("data:")
	) {
		return image;
	}
	return image.startsWith("/") ? image : `/${image}`;
}
