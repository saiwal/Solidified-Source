import { apiFetch } from "@utsukta/spa-core/lib/fetch";
import { getCsrfToken } from "@utsukta/spa-core/lib/csrf";
import { queryClient } from "@utsukta/spa-core/lib/query-client";
import { translate } from "@utsukta/spa-core/i18n";

export interface ProfileListItem {
  id: number;
  profile_name: string;
  is_default: boolean;
  fullname: string;
  pdesc: string;
}

export interface ProfileData extends ProfileListItem {
  homepage: string;
  hometown: string;
  gender: string;
  dob: string;
  about: string;
  keywords: string;
  hide_friends: number;
  publish: number;
  marital: string;
  sexual: string;
  politic: string;
  religion: string;
  music: string;
  book: string;
  tv: string;
  film: string;
  interest: string;
  romance: string;
  employment: string;
  education: string;
  likes: string;
  dislikes: string;
  contact: string;
  channels: string;
  address: string;
  locality: string;
  region: string;
  postal_code: string;
  country_name: string;
  partner: string;
  /** YYYY-MM-DD, or "" when unset. */
  howlong: string;
  avatar_l: string | null;
  cover_url: string | null;
  // Admin-defined fields (profdef), values from profext
  custom_fields?: CustomProfileField[];
}

export interface CustomProfileField {
  name: string;
  label: string;
  help: string;
  type: string;
  // select choices; empty for every other type
  options: string[];
  value: string;
}

export interface ProfilesListResult {
  profiles: ProfileListItem[];
  multiProfilesEnabled: boolean;
  defaultProfileId: number | null;
}

export async function fetchProfiles(): Promise<ProfilesListResult> {
  const res = await apiFetch("/spa/profiles");
  if (!res.ok) throw new Error(`${translate("ui.load_failed")} (${res.status})`);
  const json = await res.json();
  const meta = json.meta ?? {};
  return {
    profiles: (json.data ?? []) as ProfileListItem[],
    multiProfilesEnabled: meta.multi_profiles_enabled ?? false,
    defaultProfileId: meta.default_profile_id ?? null,
  };
}

export async function fetchProfile(id: string | number): Promise<ProfileData> {
  const res = await apiFetch(`/spa/profiles/${id}`);
  if (!res.ok) throw new Error(`${translate("ui.load_failed")} (${res.status})`);
  const { data } = await res.json();
  return data as ProfileData;
}

export async function createProfile(profile_name: string): Promise<number> {
  const res = await apiFetch("/spa/profiles/new", {
    method: "POST",
    body: JSON.stringify({ profile_name }),
  });
  if (!res.ok) throw new Error(translate("profiles.create_error"));
  const { data } = await res.json();
  invalidateProfileViews();
  return data.id as number;
}

// The profile page, contact card, chanview and nav all read channel identity
// (name, about, avatar, cover) under their own query keys; without this they
// serve the pre-edit copy for staleTime after any profile/photo write.
function invalidateProfileViews(): void {
  const keys = ["channel-profile", "contact-card", "profiles", "xchan", "nav",
                "photo-albums", "albums"];
  queryClient.invalidateQueries({
    predicate: (q) => keys.includes(q.queryKey[0] as string),
  });
}

export async function saveProfile(
  id: string | number,
  payload: Partial<ProfileData>,
): Promise<void> {
  const res = await apiFetch(`/spa/profiles/${id}`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const j = await res.json().catch(() => ({}));
    throw new Error(j?.error?.message ?? translate("ui.err_save"));
  }
  invalidateProfileViews();
}

export async function deleteProfile(id: string | number): Promise<void> {
  const res = await apiFetch(`/spa/profiles/${id}/delete`, {
    method: "POST",
    body: JSON.stringify({}),
  });
  if (!res.ok) {
    const j = await res.json().catch(() => ({}));
    throw new Error(j?.error?.message ?? translate("ui.err_delete"));
  }
  invalidateProfileViews();
}

export interface ProfileContact {
  abook_id: number;
  xchan_hash: string;
  name: string;
  address: string;
  photo: string;
}

/** Connections assigned to this profile (abook_profile). */
export async function fetchProfileContacts(id: number): Promise<ProfileContact[]> {
  const res = await apiFetch(`/spa/profiles/${id}/contacts`);
  if (!res.ok) throw new Error(`${translate("ui.load_failed")} (${res.status})`);
  return (await res.json()).data ?? [];
}

/** Toggles one connection's assignment to this profile. */
export async function toggleProfileContact(id: number, abookId: number): Promise<void> {
  const res = await apiFetch(`/spa/profiles/${id}/contacts`, {
    method: "POST",
    body: JSON.stringify({ abook_id: abookId }),
  });
  if (!res.ok) throw new Error(`${translate("ui.err_save")} (${res.status})`);
}

/**
 * Assign/unassign every member of a contact role or privacy group.
 * dryRun reports what would change: `moved` = members leaving another profile.
 */
export async function bulkProfileContacts(
  id: number,
  source: { role: string } | { gid: number },
  mode: "add" | "remove",
  dryRun = false,
): Promise<{ changed: number; moved: number }> {
  const res = await apiFetch(`/spa/profiles/${id}/contacts`, {
    method: "POST",
    body: JSON.stringify({ ...source, mode, dry_run: dryRun }),
  });
  if (!res.ok) throw new Error(`${translate("ui.err_save")} (${res.status})`);
  return (await res.json()).data;
}

export interface AvatarUploadResult {
  avatar_l?: string;
  avatar_m?: string;
  avatar_s?: string;
  cover_url?: string;
}

function avatarExt(mimetype: string): string {
  if (mimetype === "image/gif") return "gif";
  if (mimetype === "image/webp") return "webp";
  if (mimetype === "image/png") return "png";
  return "jpg";
}

export function uploadPhoto(
  type: "avatar" | "cover",
  blob: Blob,
  onProgress?: (pct: number) => void,
  profileId?: number | string,
): Promise<AvatarUploadResult> {
  return new Promise(async (resolve, reject) => {
    const token = await getCsrfToken().catch(() => "");
    const fd = new FormData();
    const ext = type === "avatar" ? avatarExt(blob.type) : "jpg";
    fd.append("file", blob, `${type}.${ext}`);

    const xhr = new XMLHttpRequest();
    const profile = profileId != null ? `&profile=${encodeURIComponent(profileId)}` : "";
    xhr.open("POST", `/spa/avatar?type=${type}${profile}`);
    xhr.withCredentials = true;
    xhr.setRequestHeader("X-CSRF-Token", token);

    if (onProgress) {
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
      };
    }

    xhr.onload = () => {
      if (xhr.status < 300) {
        try {
          const json = JSON.parse(xhr.responseText);
          invalidateProfileViews();
          resolve((json.data ?? {}) as AvatarUploadResult);
        } catch {
          reject(new Error(translate("ui.err_upload")));
        }
      } else {
        reject(new Error(`${translate("ui.err_upload")} (${xhr.status})`));
      }
    };

    xhr.onerror = () => reject(new Error(translate("ui.err_network")));
    xhr.send(fd);
  });
}
