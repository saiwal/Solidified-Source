// src/modules/notify/api.ts
import { apiFetch } from "@utsukta/spa-core/lib/fetch";
import { translate } from "@utsukta/spa-core/i18n";

export async function resolveNotify(id: string): Promise<{ link: string }> {
  const res = await apiFetch(`/spa/notify/${id}`);
  if (!res.ok) throw new Error(`${translate("ui.load_failed")} (${res.status})`);
  const json = await res.json();
  return json.data as { link: string };
}

export interface NotificationEntry {
  notify_id?: number;
  notify_link?: string;
  name?: string;
  photo?: string;
  when?: string;
  message?: string;
  seen?: boolean;
  b64mid?: string;
}

export async function fetchNotifications(): Promise<NotificationEntry[]> {
  const res = await apiFetch("/spa/notifications");
  if (!res.ok) throw new Error(`${translate("ui.load_failed")} (${res.status})`);
  const json = await res.json();
  return (json.data ?? []) as NotificationEntry[];
}
