import { resetCsrfToken } from "@utsukta/spa-core/lib/csrf";
import { translate } from "@utsukta/spa-core/i18n";

export async function fetchLoginToken(): Promise<string> {
  const res = await fetch("/spa/login", { credentials: "include" });
  if (!res.ok) throw new Error(translate("auth.load_form_error"));
  const json = await res.json();
  return json.data?.token ?? "";
}

export async function submitLogin(
  username: string,
  password: string,
  token: string,
  remember: boolean,
): Promise<{ nick: string }> {
  const res = await fetch("/spa/login", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password, token, remember }),
  });

  const json = await res.json();

  if (!res.ok) {
    throw new Error(json.error?.message ?? translate("auth.login_failed"));
  }

  // The CSRF token is derived from the session id, which login may replace:
  // the next write fetches a fresh one instead of failing once on the old.
  resetCsrfToken();
  return json.data as { nick: string };
}

// Resolves the remote hub's OWA handshake URL; `dest` is the path on this
// site the visitor should land on after authenticating.
export async function submitRmagic(
  address: string,
  dest: string,
): Promise<string> {
  const res = await fetch("/spa/rmagic", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ address, dest }),
  });

  const json = await res.json();

  if (!res.ok) {
    throw new Error(json.error?.message ?? translate("auth.remote_login_failed"));
  }

  return json.data.url as string;
}
