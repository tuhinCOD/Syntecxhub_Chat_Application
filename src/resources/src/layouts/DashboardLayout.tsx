import { Outlet } from "react-router-dom";

import { ChatProvider, useChat } from "@/context/ChatContext";
import "@/pages/dashboard/DashboardPage.scss";

import DashboardHeader from "./DashboardHeader";
import DashboardSidebar from "./DashboardSidebar";

function ChatShell() {
	const { activeConversationId } = useChat();
	return (
		<div
			className={`chat-app ${activeConversationId ? "has-active-chat" : ""}`}
		>
			<DashboardSidebar />
			<div className="chat-main">
				<DashboardHeader />
				<div className="chat-content">
					<Outlet />
				</div>
			</div>
		</div>
	);
}

export default function DashboardLayout() {
	return (
		<ChatProvider>
			<ChatShell />
		</ChatProvider>
	);
}
