// src/modules/messenger/index.ts
import { createEffect, createRoot } from "solid-js";
import { registerModule } from "@utsukta/spa-core/module-registry";
import { useI18n } from "@utsukta/spa-core/i18n";
import { usePageNick } from "@utsukta/spa-core/store/site-config";
import { currentNick } from "@utsukta/spa-core/store/auth-store";
import { chatNavBadge } from "@/modules/chat/unread";
import { loadSession, matrixEnabled, matrixUnread } from "./matrix-session";

const messengerView = () => import("./views/MessengerView");

registerModule({
  id: "messenger",
  i18n: ["chat", "matrix"],
  // One view for every path: it parses the channel and selection out of the
  // url itself, so picking a conversation never remounts the list. On your
  // own nick it's your mailbox; on another channel, your DMs with it and the
  // rooms it lets you into.
  routes: [
    { path: "/messenger", component: messengerView },
    { path: "/messenger/*rest", component: messengerView },
    // Chatrooms live here too, at core's /chat/:nick[/:roomId] urls.
    { path: "/chat/*rest", component: messengerView },
  ],
  requiresAuth: true,
  searchItems: [
    { path: () => `/chat/${currentNick()}`, label: () => useI18n().t("messenger.tab_rooms"), context: "owner", requiresApp: "/chat/" },
    { path: () => `/messenger/${currentNick()}/matrix`, label: () => useI18n().t("matrix.title"), context: "owner", module: "matrix" },
  ],
  navItem: {
    label: () => useI18n().t("nav.messenger"),
    icon: "chat",
    path: "/messenger",
    href: () => `/messenger/${usePageNick()()}`,
    context: "local",
    // Unread rooms on your own channel, and unread Matrix conversations.
    badge: () => (chatNavBadge() ?? 0) + matrixUnread() || undefined,
    hidden: false, // SPA-exclusive item: owner nav needs the explicit false (see inbox)
  },
  permissions: [],
});

// Matrix connects by itself only for those who chose that (the Matrix tab's ⋯
// menu), and once the page has had time to load: it's about 9 MB of code.
createRoot(() => createEffect(() => matrixEnabled() && !!loadSession()?.auto, (auto) => {
  if (!auto) return;
  const timer = setTimeout(() => void import("./matrix/client").then((m) => m.connectQuietly()).catch(() => {}), 3000);
  return () => clearTimeout(timer);
}));
