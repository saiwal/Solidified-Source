import { apiFetch } from "@utsukta/spa-core/lib/fetch";
import { translate } from "@utsukta/spa-core/i18n";

export interface ChannelRole {
  value: string;
  label: string;
}

export interface FederationProtocol {
  name: string;
  description: string;
  photo: string;
}

export interface IntegrationApp {
  name: string;
  description: string;
  photo: string;
}

export interface HubTheme {
  id: string;
  name: string;
  description: string;
  screenshot: string | null;
  /** a classic theme's schemes; [] for spa-core themes */
  schemas: string[];
  /** a spa-core theme: the SPA display prefs below apply to it */
  spa: boolean;
  /** display prefs the theme pins (its php/fixed_settings.php) */
  fixed: string[];
}

export interface NewChannelMeta {
  default_role: string;
  roles: ChannelRole[];
  nickhub: string;
  total_channels: number;
  limit: number | null;
  canadd: boolean;
  protocols: FederationProtocol[];
  integrations: IntegrationApp[];
  themes: HubTheme[];
  default_theme: string;
  widget_shell: string;
}

export interface CheckAddrResult {
  suggestion: string;
  available: boolean;
}

export interface CreateChannelPayload {
  name: string;
  nickname: string;
  permissions_role?: string;
  protocols?: string[];
  integrations?: string[];
  theme?: string;
  schema?: string;
  widget_shell?: string;
  color_scheme?: string;
  custom_theme_colors?: string;
  font_size?: string;
  corner_radius?: string;
}

export interface CreateChannelResult {
  channel_id: number;
  nick: string;
  redirect_to: string;
}

async function unwrap<T>(res: Response): Promise<T> {
  const json = await res.json();
  if (!res.ok) throw new Error(json.error?.message ?? translate("channel_create.create_failed"));
  return json.data as T;
}

export async function fetchNewChannelMeta(): Promise<NewChannelMeta> {
  return unwrap(await apiFetch("/spa/new-channel"));
}

export async function fetchNameSuggestion(name: string): Promise<string> {
  const { suggestion } = await unwrap<{ suggestion: string }>(
    await apiFetch(`/spa/new-channel/autofill?name=${encodeURIComponent(name)}`)
  );
  return suggestion;
}

export async function checkNickname(nickname: string, name: string): Promise<CheckAddrResult> {
  const params = new URLSearchParams({ nickname, name });
  return unwrap(await apiFetch(`/spa/new-channel/checkaddr?${params.toString()}`));
}

export async function createChannel(payload: CreateChannelPayload): Promise<CreateChannelResult> {
  return unwrap(
    await apiFetch("/spa/new-channel", {
      method: "POST",
      body: JSON.stringify(payload),
    })
  );
}
