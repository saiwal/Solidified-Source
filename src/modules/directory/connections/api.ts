import { apiFetch, apiError } from "@utsukta/spa-core/lib/fetch";
import { translate } from "@utsukta/spa-core/i18n";
import { hubText } from "@utsukta/spa-core/lib/app-labels";

export type ConnectionStatus =
  | "pending"
  | "blocked"
  | "ignored"
  | "hidden"
  | "archived"
  | "not_here";

export type ConnectionOrder =
  | "name"
  | "name_desc"
  | "connected"
  | "connected_desc"
  | "recent";

export type ConnectionFilter =
  | "active"
  | "pending"
  | "blocked"
  | "ignored"
  | "hidden"
  | "archived"
  // Every hub of theirs flagged dead / no post from them in 180 days.
  | "unreachable"
  | "inactive"
  | "recent"
  | "all"
  // Connections that carry a message filter — the inbox rules overview.
  | "filtered";

export interface Connection {
  id: number;
  xchan_hash: string;
  name: string;
  address: string;
  url: string;
  photo: string;
  network: string;
  is_forum: boolean;
  connected: string;
  closeness: number;
  role: string;
  status: ConnectionStatus[];
  pending: boolean;
  profile_id: number | null;
  granted_perms: string[];
  // abook_incl / abook_excl. Only populated by the paginated list endpoint.
  incl?: string;
  excl?: string;
  /** List endpoint only: all their hubs are dead (site_dead / hubloc_error). */
  unreachable?: boolean;
  /** List endpoint only: newest item they authored in this channel (UTC). */
  last_post?: string;
}

export interface ConnectionsMeta {
  total: number;
  limit: number;
  offset: number;
  filter: ConnectionFilter;
  order: ConnectionOrder;
}

export interface ConnectionsResponse {
  meta: ConnectionsMeta;
  connections: Connection[];
}

export async function fetchConnections(params: {
  filter?: ConnectionFilter;
  // Handlers/Connections.php adds `AND xchan.xchan_pubforum = 1` for this.
  type?: "forum";
  search?: string;
  // their_perms keys the contact must all have granted, or ["none"].
  perms?: string[];
  /** One role's members; "" = connections with no role. */
  role?: string;
  order?: ConnectionOrder;
  start?: number;
  limit?: number;
}): Promise<ConnectionsResponse> {
  const q = new URLSearchParams();
  if (params.filter) q.set("filter", params.filter);
  if (params.type)   q.set("type",   params.type);
  if (params.search) q.set("search", params.search);
  if (params.perms?.length) q.set("perms", params.perms.join(","));
  if (params.role !== undefined) q.set("role", params.role);
  if (params.order)  q.set("order",  params.order);
  if (params.start)  q.set("start",  String(params.start));
  if (params.limit)  q.set("limit",  String(params.limit));

  const res = await apiFetch(`/spa/connections?${q}`);
  if (!res.ok) throw await apiError(res, translate("ui.load_failed"));
  const body = await res.json();
  return { connections: body.data, meta: body.meta };
}

export async function fetchConnectionByAddress(address: string): Promise<Connection | null> {
  const res = await apiFetch(`/spa/connections?address=${encodeURIComponent(address)}`);
  if (!res.ok) return null;
  const body = await res.json();
  return body.data as Connection | null;
}

export async function fetchConnectionById(id: number): Promise<Connection | null> {
  const res = await apiFetch(`/spa/connections?id=${id}`);
  if (!res.ok) return null;
  const body = await res.json();
  return body.data as Connection | null;
}

export async function approveConnection(abookId: number): Promise<void> {
  const res = await apiFetch(`/spa/connections/${abookId}/approve`, {
    method: "POST",
    body: "{}",
  });
  if (!res.ok) throw await apiError(res, translate("ui.err_save"));
}

export async function refreshConnection(abookId: number): Promise<void> {
  const res = await apiFetch(`/spa/connections/${abookId}/refresh`, {
    method: "POST",
    body: "{}",
  });
  if (!res.ok) throw await apiError(res, translate("ui.load_failed"));
}

export async function deleteConnection(abookId: number): Promise<void> {
  const res = await apiFetch(`/spa/connections/${abookId}`, { method: "DELETE" });
  if (!res.ok) throw await apiError(res, translate("ui.err_delete"));
}

export interface NewConnection {
  abook_id: number;
  xchan: string;
}

// url accepts a webbie ("bob@example.com"), a channel URL, or a bare local
// nickname. Throws with the backend's friendly message on failure — in
// particular a service-class total_channels quota message.
export async function connectToChannel(url: string): Promise<NewConnection> {
  const res = await apiFetch("/spa/connections/connect", {
    method: "POST",
    body: JSON.stringify({ url }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body?.error?.message ?? `${translate("ui.err_connect")} (${res.status})`);
  }
  const body = await res.json();
  return body.data as NewConnection;
}

export interface Permcat {
  name: string;
  label: string;
  system: boolean;
  is_default: boolean;
  /** Connections holding this role (GET permcats only). */
  count?: number;
}

export interface PermcatPermEntry {
  key: string;
  label: string;
  value: boolean;
  inherited: boolean;
}

export interface PermcatDetail extends Permcat {
  perms: PermcatPermEntry[];
}

export interface PermEntry {
  key: string;
  label: string;
  their: boolean;
  my: boolean;
}

export interface ConnectionPerms {
  incl: string;
  excl: string;
  perms: PermEntry[];
}

/** The three roles every hub has come with an English label; your own keep the name you gave them. */
export const roleName = (name: string, label: string) => hubText(`connection.role_${name}`, label);

export async function fetchPermcats(): Promise<Permcat[]> {
  const res = await apiFetch("/spa/connections/permcats");
  if (!res.ok) throw await apiError(res, translate("ui.load_failed"));
  const body = await res.json();
  return (body.data as Permcat[]).map((r) => ({ ...r, label: roleName(r.name, r.label) }));
}

/** Roles with member counts, plus how many connections have no role. */
export async function fetchRoleSummary(): Promise<{ roles: Permcat[]; unassigned: number }> {
  const res = await apiFetch("/spa/connections/permcats");
  if (!res.ok) throw await apiError(res, translate("ui.load_failed"));
  const body = await res.json();
  const roles = (body.data as Permcat[]).map((r) => ({ ...r, label: roleName(r.name, r.label) }));
  return { roles, unassigned: body.meta?.unassigned ?? 0 };
}

export async function createPermcat(name: string): Promise<Permcat> {
  const res = await apiFetch("/spa/connections/permcats", {
    method: "POST",
    body: JSON.stringify({ name }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body?.error?.message ?? `${translate("ui.err_save")} (${res.status})`);
  }
  const body = await res.json();
  return body.data as Permcat;
}

export async function fetchPermcatDetail(name: string): Promise<PermcatDetail> {
  const q = new URLSearchParams({ name });
  const res = await apiFetch(`/spa/connections/permcats?${q}`);
  if (!res.ok) throw await apiError(res, translate("ui.load_failed"));
  const body = await res.json();
  return body.data as PermcatDetail;
}

export async function updatePermcatPerms(name: string, perms: string[]): Promise<Permcat> {
  const res = await apiFetch("/spa/connections/permcats", {
    method: "POST",
    body: JSON.stringify({ name, perms }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body?.error?.message ?? `${translate("ui.err_save")} (${res.status})`);
  }
  const body = await res.json();
  return body.data as Permcat;
}

export async function setDefaultPermcat(name: string, isDefault: boolean): Promise<Permcat> {
  const res = await apiFetch("/spa/connections/permcats", {
    method: "POST",
    body: JSON.stringify({ name, set_default: isDefault }),
  });
  if (!res.ok) throw await apiError(res, translate("ui.err_save"));
  const body = await res.json();
  return body.data as Permcat;
}

export async function assignPermcatToGroup(name: string, gid: number): Promise<{ assigned: number }> {
  const res = await apiFetch("/spa/connections/permcats/assign-group", {
    method: "POST",
    body: JSON.stringify({ name, gid }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body?.error?.message ?? `${translate("ui.err_save")} (${res.status})`);
  }
  const body = await res.json();
  return body.data as { assigned: number };
}

export async function deletePermcat(name: string): Promise<void> {
  const q = new URLSearchParams({ name });
  const res = await apiFetch(`/spa/connections/permcats?${q}`, {
    method: "DELETE",
  });
  if (!res.ok) throw await apiError(res, translate("ui.err_delete"));
}

export async function fetchConnectionPerms(abookId: number): Promise<ConnectionPerms> {
  const res = await apiFetch(`/spa/connections/${abookId}/perms`);
  if (!res.ok) throw await apiError(res, translate("ui.load_failed"));
  const body = await res.json();
  return body.data as ConnectionPerms;
}

export async function fetchConnectionGroups(abookId: number): Promise<number[]> {
  const res = await apiFetch(`/spa/connections/${abookId}/groups`);
  if (!res.ok) throw await apiError(res, translate("ui.load_failed"));
  const body = await res.json();
  return body.data as number[];
}

export async function updateConnection(
  abookId: number,
  fields: {
    role?: string;
    closeness?: number;
    blocked?: boolean;
    ignored?: boolean;
    archived?: boolean;
    hidden?: boolean;
    incl?: string;
    excl?: string;
    profile_id?: number | null;
  },
): Promise<void> {
  const res = await apiFetch(`/spa/connections/${abookId}`, {
    method: "POST",
    body: JSON.stringify(fields),
  });
  if (!res.ok) throw await apiError(res, translate("ui.err_save"));
}
