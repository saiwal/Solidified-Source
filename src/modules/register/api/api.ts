import { translate } from "@utsukta/spa-core/i18n";

export interface RegisterConfig {
  policy: number;
  closed: boolean;
  invite_only: boolean;
  invite_also: boolean;
  auto_channel_create: boolean;
  verify_email: boolean;
  tos_url: string;
  min_age: number;
  no_age_restriction: boolean;
  enable_tos: boolean;
  register_text: string;
  site_name: string;
  nickhub: string;
  token: string;
}

export interface RegisterPayload {
  token: string;
  email?: string;
  password: string;
  password2: string;
  name?: string;
  nickname?: string;
  tos: boolean;
  invite_code?: string;
  register_msg?: string;
}

export type RegisterResult =
  | { next: "complete"; nick: string }
  | { next: "check_email"; regate_url: string }
  | { next: "pending_approval" };

export interface RegateState {
  type: "e" | "a" | "i";
  email: string;
  expired: boolean;
  pending_approval: boolean;
}

export type RegateResult =
  | { next: "complete"; nick: string }
  | { next: "pending_approval" };

export async function fetchRegateState(token: string): Promise<RegateState> {
  const res = await fetch(`/spa/regate/${encodeURIComponent(token)}`, {
    credentials: "include",
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error?.message ?? translate("auth.invalid_verify_link"));
  return json.data as RegateState;
}

export async function submitRegate(token: string, pin: string): Promise<RegateResult> {
  const res = await fetch(`/spa/regate/${encodeURIComponent(token)}`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pin }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error?.message ?? translate("auth.verify_failed"));
  return json.data as RegateResult;
}

export async function fetchRegisterConfig(): Promise<RegisterConfig> {
  const res = await fetch("/spa/register", { credentials: "include" });
  if (!res.ok) throw new Error(translate("auth.load_register_error"));
  const json = await res.json();
  return json.data as RegisterConfig;
}

export async function submitRegister(payload: RegisterPayload): Promise<RegisterResult> {
  const res = await fetch("/spa/register", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const json = await res.json();
  if (!res.ok) {
    throw new Error(json.error?.message ?? translate("auth.register_failed"));
  }
  return json.data as RegisterResult;
}
