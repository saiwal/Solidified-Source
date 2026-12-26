// src/modules/channel/views/ProfileView.tsx
import { createSignal, Show, For } from "solid-js";
import { createAsyncResource } from "@utsukta/spa-core/lib/createAsyncResource";
import AsyncBoundary from "@/shared/views/AsyncBoundary";
import { usePageNick, useViewerRole } from "@utsukta/spa-core/store/site-config";
import { MdFillLocation_on, MdFillPublic, MdFillRss_feed, MdOutlineMail, MdOutlineEdit, MdOutlineSettings } from "solid-icons/md";
import { useAuth } from "@utsukta/spa-core/store/auth-store";
import { openComposer } from "@/shared/views/modal-host";
import { apiFetch } from "@utsukta/spa-core/lib/fetch";
import { addConnection } from "@/modules/directory/people/api";
import { useI18n } from "@utsukta/spa-core/i18n";
import { sanitizeHtml } from "@utsukta/spa-core/lib/sanitize";
import { oembedResolver } from "@utsukta/spa-core/lib/oembedResolver";
import { openFeedModal } from "@utsukta/spa-core/store/feed-modal";
import { bbcodeDisplay } from "@utsukta/spa-core/lib/renderBody";
import { Button, IconButton } from "@ui/Button";
import PageActions from "@/shared/views/layout/PageActions";
import { CopyButton } from "@ui/CopyButton";
import { Card } from "@ui/Card";
import { Badge } from "@ui/Badge";
import { Avatar } from "@ui/Avatar";
import { ChatAppsButton } from "@/shared/views/ChatApps";
import { fitVars } from "@/shared/lib/fit-vars";
import { Skeleton } from "@ui/Skeleton";

type ChannelProfile = {
  channel_name: string;
  channel_address: string;
  xchan_addr: string;
  channel_photo_l: string;
  channel_cover: string;
  pdesc: string;
  about: string;
  location: string;
  homepage: string;
  hometown: string;
  keywords: string[];
  gender: string;
  marital: string;
  partner?: string;
  howlong?: string;
  sexual: string;
  politic: string;
  religion: string;
  dob: string;
  music: string;
  book: string;
  tv: string;
  film: string;
  interest: string;
  romance: string;
  work: string;
  education: string;
  likes: string;
  dislikes: string;
  contact: string;
  channels: string;
  connections: number;
  is_connected: boolean;
  /** Connected, but the other channel hasn't approved the request yet. */
  is_pending?: boolean;
  connect_url: string;
  channel_hash?: string;
  feed_url?: string;
  is_remote?: boolean;
  actor_fields?: { name: string; value: string }[];
  // Admin-defined profile fields (profdef/profext) on local channels
  custom_fields?: { name: string; label: string; type: string; value: string }[];
};

async function fetchProfile(nick: string): Promise<ChannelProfile | null> {
  if (!nick) return null;
  const res = await apiFetch(`/spa/profile/${nick}`);
  if (!res.ok) return null;
  const { data } = await res.json();
  if (!data) return null;
  return data as ChannelProfile;
}

// Profile fields (about, interest, likes, dislikes, contact, channels, music,
// book, tv, film, romance, work, education) are stored as raw BBCode source
// on local channels, mirroring core's advanced_profile()/prepare_text() —
// convert then sanitize before injecting as HTML.
function renderBbcode(raw?: string): string {
  if (!raw) return "";
  try {
    return sanitizeHtml(bbcodeDisplay(raw, { oembedResolver }));
  } catch {
    return "";
  }
}

/** `nick` + `previewId`: the owner's preview of one of their profiles (profile editor). */
export default function ProfileView(props: { full?: boolean; nick?: string; previewId?: number }) {
  const pageNick = usePageNick();
  const nick = () => props.nick ?? pageNick();
  const viewerRole = useViewerRole();
  // The preview query string rides in the source, so it gets its own cache
  // entry under "channel-profile" (which profile saves invalidate).
  const [profile] = createAsyncResource(
    "channel-profile",
    () => (props.previewId && nick() ? `${nick()}?preview=${props.previewId}` : nick()),
    fetchProfile,
  );

  const isOwner = () => viewerRole() === "owner";
  const isVisitor = () => viewerRole() === "remote" || viewerRole() === "anonymous";
  const p = () => profile();
  const { t } = useI18n();

  return (
    <div class="mb-6">
      <Show when={!props.previewId}>
      <PageActions mobileOnly actions={[
        { label: t("channel.edit_profile"), icon: MdOutlineEdit, href: "/settings/profile", show: isOwner() },
        { label: t("nav.settings"), icon: MdOutlineSettings, href: "/settings", show: isOwner() },
      ]} />
      </Show>
      <AsyncBoundary quiet fallback={<ProfileSkeleton full={props.full} />}>
      {/* Keyed: the cards read the profile once at setup, so a refetched
          profile has to remount them. */}
      <Show when={p()} keyed>
        {(prof) => (
          <Show
            when={props.full}
            fallback={<CompactCard p={prof} isOwner={isOwner()} isVisitor={isVisitor()} />}
          >
            <FullCard p={prof} isOwner={isOwner()} isVisitor={isVisitor()} />
          </Show>
        )}
      </Show>
      </AsyncBoundary>
    </div>
  );
}

// ─── Copy-to-clipboard address badge ────────────────────────────────────────

function AddressRow(props: { address: string }) {
  const { t } = useI18n();
  return (
    <span class="hz-profile-addr inline-flex items-center gap-1 text-sm text-muted">
      <span>@{props.address}</span>
      <CopyButton
        value={props.address}
        label={t("ui.copy_address")}
        copiedLabel={t("ui.copied")}
        size="sm"
      />
    </span>
  );
}

// ─── Shared header (cover + avatar + name + connect) ────────────────────────

function ProfileHeader(props: {
  p: ChannelProfile;
  isOwner: boolean;
  isVisitor: boolean;
}) {
  const { p } = props;
  const { t } = useI18n();

  return (
    <>
      {/* Cover */}
      <div class="hz-profile-cover relative bg-gradient-to-br from-accent to-accent-txt" style="aspect-ratio: 3 / 1;">
        <Show when={p.channel_cover}>
          <img src={p.channel_cover} alt="" class="absolute inset-0 w-full h-full object-cover" />
        </Show>
        <div class="absolute -bottom-10 left-5">
          <Avatar src={p.channel_photo_l} name={p.channel_name} size={20} class="hz-profile-avatar ring-4 ring-surface" />
        </div>
        <Show when={props.isOwner}>
          <a
            href="/settings/profile"
            class="hz-profile-edit absolute top-3 right-3 px-3 py-1.5 text-xs font-medium rounded-lg bg-black/40 hover:bg-black/60 text-white backdrop-blur-sm transition-colors"
          >
            {t("channel.edit_profile")}
          </a>
        </Show>
      </div>

      {/* Name row */}
      <div class="hz-profile-namerow pt-12 px-5 flex items-start justify-between gap-3">
        <div>
          <h1 class="hz-profile-name text-lg font-bold leading-tight text-txt" style={fitVars(p.channel_name)}>{p.channel_name}</h1>
          <AddressRow address={p.xchan_addr || p.channel_address} />
          <Show when={p.pdesc}>
            <p class="hz-profile-pdesc text-xs text-muted mt-0.5 italic">{p.pdesc}</p>
          </Show>
        </div>
        <div class="hz-profile-actions flex items-center gap-2 shrink-0">
          {/* Local channels: open the filterable subscribe modal. Remote
              actors have no local /spa/feed to filter — link straight to
              their home hub's own feed instead, same as before. */}
          <Show when={p.feed_url}>
            <Show
              when={!p.is_remote}
              fallback={
                <a
                  href={p.feed_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={t("channel.rss_feed")}
                  class="p-1.5 rounded-full border border-rim text-muted hover:text-accent hover:border-accent transition-colors"
                >
                  <MdFillRss_feed size={16} />
                </a>
              }
            >
              <IconButton
                label={t("channel.rss_feed")}
                size="sm"
                onClick={() => openFeedModal(p.channel_address)}
              >
                <MdFillRss_feed size={16} />
              </IconButton>
            </Show>
          </Show>
          <Show when={!props.isOwner}>
            <ChatAppsButton xchan={p.channel_hash} size="md" />
            <FollowButton p={p} isVisitor={props.isVisitor} />
          </Show>
        </div>
      </div>
    </>
  );
}

// ─── Compact card (shown on /channel/:nick) ──────────────────────────────────

function CompactCard(props: { p: ChannelProfile; isOwner: boolean; isVisitor: boolean }) {
  const { p } = props;
  const { t } = useI18n();

  return (
    <Card raised class="hz-nameplate overflow-hidden">
      <ProfileHeader p={p} isOwner={props.isOwner} isVisitor={props.isVisitor} />

      <div class="px-5 pb-5">
        {/* Remote badge */}
        <Show when={p.is_remote}>
          <div class="mt-3">
            <Badge>
              <MdFillPublic size={11} /> {t("channel.remote_channel")}
            </Badge>
          </div>
        </Show>

        {/* Bio (remote actor summary or local about) */}
        <Show when={p.is_remote && p.about}>
          <p class="mt-3 text-xs text-txt leading-relaxed line-clamp-3">{p.about}</p>
        </Show>

        {/* Location + gender (local only) */}
        <Show when={!p.is_remote && (p.location || p.gender)}>
          <div class="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
            <Show when={p.location}>
              <span class="flex items-center gap-1">
                <MdFillLocation_on size={14} /> {p.location}
              </span>
            </Show>
            <Show when={p.gender}>
              <span>{p.gender}</span>
            </Show>
          </div>
        </Show>

        {/* Keywords */}
        <Show when={p.keywords.length > 0}>
          <div class="mt-3 flex flex-wrap gap-1.5">
            <For each={p.keywords}>
              {(tag) => (
                <Badge>#{tag}</Badge>
              )}
            </For>
          </div>
        </Show>

        {/* AP actor fields (remote) / admin-defined fields (local) */}
        <Show when={(p.is_remote && (p.actor_fields?.length ?? 0) > 0) || p.custom_fields?.some(customFieldShown)}>
          <div class="mt-3 space-y-1">
            <For each={p.is_remote ? p.actor_fields : []}>
              {(f) => (
                <div class="flex gap-2 text-xs">
                  <span class="text-muted w-20 shrink-0">{f.name}</span>
                  <span class="text-txt">{f.value}</span>
                </div>
              )}
            </For>
            <For each={p.custom_fields?.filter(customFieldShown)}>
              {(f) => (
                <div class="flex gap-2 text-xs">
                  <span class="text-muted w-20 shrink-0">{f.label}</span>
                  <Show
                    when={f.type === "tags"}
                    fallback={<span class="text-txt">{f.type === "checkbox" ? "\u2713" : f.value}</span>}
                  >
                    <div class="flex flex-wrap gap-1.5">
                      <For each={splitTags(f.value)}>
                        {(tag) => (
                          <span class="px-2 py-0.5 rounded-full bg-overlay text-muted">{tag}</span>
                        )}
                      </For>
                    </div>
                  </Show>
                </div>
              )}
            </For>
          </div>
        </Show>

        {/* Contact info */}
        <Show when={p.homepage || p.contact}>
          <div class="mt-3 space-y-1">
            <Show when={p.homepage}>
              <a
                href={p.homepage}
                target="_blank"
                rel="noopener noreferrer"
                class="flex items-center gap-1 text-xs text-muted hover:text-accent transition-colors"
              >
                <MdFillPublic size={13} />
                {p.homepage.replace(/^https?:\/\//, "")}
              </a>
            </Show>
            <Show when={p.contact}>
              <p
                class="text-xs text-muted [&_a]:text-accent [&_a]:no-underline [&_a]:hover:underline"
                innerHTML={renderBbcode(p.contact)}
              />
            </Show>
          </div>
        </Show>

        {/* View full profile (local only) */}
        <Show when={!p.is_remote}>
          <div class="mt-3 flex justify-end">
            <a
              href={`/profile/${p.channel_address}`}
              class="hz-profile-more text-xs text-muted hover:text-accent transition-colors"
            >
              {t("channel.more_details")} →
            </a>
          </div>
        </Show>
      </div>
    </Card>
  );
}

// ─── Full card (shown on /profile/:nick) ─────────────────────────────────────

function FullCard(props: { p: ChannelProfile; isOwner: boolean; isVisitor: boolean }) {
  const { p } = props;
  const { t, locale } = useI18n();

  return (
    // hz-profile-*: hooks for overlay themes (gazette's profile feature).
    <Card raised class="hz-profile-full overflow-hidden">
      <ProfileHeader p={p} isOwner={props.isOwner} isVisitor={props.isVisitor} />

      <div class="px-5 pb-6 space-y-5 mt-4">
        {/* About — local channels store raw BBCode source; remote AP actor
            summaries arrive pre-stripped of tags (see FetchesRemoteActor.php),
            so they're rendered as plain text rather than re-parsed as BBCode. */}
        <Show when={p.about}>
          <Show
            when={!p.is_remote}
            fallback={<p class="hz-profile-about text-sm text-txt leading-relaxed whitespace-pre-line">{p.about}</p>}
          >
            <div
              class="hz-profile-about text-sm text-txt leading-relaxed prose prose-sm dark:prose-invert max-w-none
                     prose-a:text-accent-txt prose-a:no-underline prose-a:hover:underline"
              innerHTML={renderBbcode(p.about)}
            />
          </Show>
        </Show>

        {/* Meta bar */}
        <div class="hz-profile-meta flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted">
          <Show when={p.location}>
            <span class="flex items-center gap-1">
              <MdFillLocation_on size={14} /> {p.location}
            </span>
          </Show>
          <Show when={p.homepage}>
            <a
              href={p.homepage}
              target="_blank"
              rel="noopener noreferrer"
              class="flex items-center gap-1 hover:text-accent transition-colors"
            >
              <MdFillPublic size={13} /> {p.homepage.replace(/^https?:\/\//, "")}
            </a>
          </Show>
        </div>

        {/* Keywords */}
        <Show when={p.keywords.length > 0}>
          <div class="flex flex-wrap gap-1.5">
            <For each={p.keywords}>
              {(tag) => (
                <Badge>#{tag}</Badge>
              )}
            </For>
          </div>
        </Show>

        {/* Field sections */}
        <Show when={
          p.gender || p.marital || p.partner || p.sexual || (p.dob && p.dob !== "0000-00-00") || p.hometown ||
          p.politic || p.religion || p.interest || p.romance || p.likes || p.dislikes ||
          p.music || p.book || p.tv || p.film || p.work || p.education || p.contact || p.channels
        }>
          <div class="hz-profile-facts border-t border-rim pt-5 space-y-5">
            <Show when={p.gender || p.marital || p.partner || p.sexual || (p.dob && p.dob !== "0000-00-00") || p.hometown}>
              <FieldSection label={t("channel.group_personal")}>
                <Field label={t("channel.field_gender")}       value={p.gender} />
                <Field label={t("channel.field_born")}         value={formatDob(p.dob, locale())} />
                <Field label={t("channel.field_hometown")}     value={p.hometown} />
                <Field label={t("channel.field_relationship")} value={p.marital} />
                <Field label={t("channel.field_partner")}      value={p.partner ?? ""} />
                <Field label={t("channel.field_since")}        value={formatDob(p.howlong ?? "", locale())} />
                <Field label={t("channel.field_sexual")}       value={p.sexual} />
              </FieldSection>
            </Show>

            <Show when={p.politic || p.religion}>
              <FieldSection label={t("channel.group_beliefs")}>
                <Field label={t("channel.field_politics")}  value={p.politic} />
                <Field label={t("channel.field_religion")}  value={p.religion} />
              </FieldSection>
            </Show>

            <Show when={p.interest || p.romance || p.likes || p.dislikes}>
              <FieldSection label={t("channel.group_interests")}>
                <Field label={t("channel.field_hobbies")}   value={p.interest} bbcode />
                <Field label={t("channel.field_romance")}   value={p.romance} bbcode />
                <Field label={t("channel.field_likes")}     value={p.likes} bbcode />
                <Field label={t("channel.field_dislikes")}  value={p.dislikes} bbcode />
              </FieldSection>
            </Show>

            <Show when={p.music || p.book || p.tv || p.film}>
              <FieldSection label={t("channel.group_culture")}>
                <Field label={t("channel.field_music")}      value={p.music} bbcode />
                <Field label={t("channel.field_books")}      value={p.book} bbcode />
                <Field label={t("channel.field_television")} value={p.tv} bbcode />
                <Field label={t("channel.field_film")}       value={p.film} bbcode />
              </FieldSection>
            </Show>

            <Show when={p.work || p.education}>
              <FieldSection label={t("channel.group_work")}>
                <Field label={t("channel.field_work")}      value={p.work} bbcode />
                <Field label={t("channel.field_education")} value={p.education} bbcode />
              </FieldSection>
            </Show>

            <Show when={p.contact || p.channels}>
              <FieldSection label={t("channel.group_contact")}>
                <Field label={t("channel.field_contact")}        value={p.contact} bbcode />
                <Field label={t("channel.field_other_channels")} value={p.channels} bbcode />
              </FieldSection>
            </Show>
          </div>
        </Show>

        {/* AP actor fields (remote channels) / admin-defined fields (local) */}
        <Show when={(p.is_remote && (p.actor_fields?.length ?? 0) > 0) || p.custom_fields?.some(customFieldShown)}>
          <div class="hz-profile-facts border-t border-rim pt-5">
            <FieldSection label={t("channel.group_profile_fields")}>
              <For each={p.is_remote ? p.actor_fields : []}>
                {(f) => <Field label={f.name} value={f.value} />}
              </For>
              {/* core renders extra fields through prepare_text(), i.e. BBCode */}
              <For each={p.custom_fields?.filter(customFieldShown)}>
                {(f) => (
                  <Field
                    label={f.label}
                    value={f.type === "checkbox" ? "\u2713" : f.value}
                    bbcode={f.type !== "tags" && f.type !== "checkbox"}
                    tags={f.type === "tags"}
                  />
                )}
              </For>
            </FieldSection>
          </div>
        </Show>
      </div>
    </Card>
  );
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

// dob's year is "0000" when the profile owner chose not to disclose their
// year of birth (Hubzilla's "no year" birthday convention) — show month/day only.
function formatDob(dob: string, locale: string): string {
  // 0001-01-01 is core's NULL_DATE: "never set" (an unset howlong), not a date.
  if (dob.startsWith("0001-01-01")) return "";
  const match = dob.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return "";
  const [, year, month, day] = match;
  if (month === "00" || day === "00") return "";
  const yearKnown = year !== "0000";
  const date = new Date(Date.UTC(yearKnown ? Number(year) : 2000, Number(month) - 1, Number(day)));
  return new Intl.DateTimeFormat(locale, {
    month: "long",
    day: "numeric",
    year: yearKnown ? "numeric" : undefined,
    timeZone: "UTC",
  }).format(date);
}

function FieldSection(props: { label: string; children: any }) {
  return (
    <div>
      <p class="hz-profile-sechead text-xs font-semibold text-muted uppercase tracking-wide mb-2.5">
        {props.label}
      </p>
      <div class="grid grid-cols-1 gap-2">
        {props.children}
      </div>
    </div>
  );
}

// An unchecked checkbox stores "0" — a truthy JS string, so it needs its own
// emptiness rule or every unchecked box renders a literal 0.
function customFieldShown(f: { type: string; value: string }): boolean {
  return f.type === "checkbox" ? f.value === "1" : Boolean(f.value);
}

// A "tags" custom field stores a plain comma-separated string (profext has no
// list type); it renders as chips, like the profile's own keywords.
function splitTags(value: string): string[] {
  return value.split(",").map((s) => s.trim()).filter(Boolean);
}

function Field(props: { label: string; value: string; bbcode?: boolean; tags?: boolean }) {
  return (
    <Show when={props.value}>
      <div class="hz-profile-fact flex gap-3">
        <span class="hz-profile-fact-label text-xs font-medium text-muted w-28 shrink-0 pt-px">{props.label}</span>
        <Show
          when={props.tags}
          fallback={
            <Show
              when={props.bbcode}
              fallback={<span class="hz-profile-fact-value text-xs text-txt leading-relaxed">{props.value}</span>}
            >
              <div
                class="hz-profile-fact-value text-xs text-txt leading-relaxed prose prose-sm dark:prose-invert max-w-none prose-p:my-0
                       prose-a:text-accent-txt prose-a:no-underline prose-a:hover:underline"
                innerHTML={renderBbcode(props.value)}
              />
            </Show>
          }
        >
          <div class="flex flex-wrap gap-1.5">
            <For each={splitTags(props.value)}>
              {(tag) => (
                <Badge>{tag}</Badge>
              )}
            </For>
          </div>
        </Show>
      </div>
    </Show>
  );
}

function FollowButton(props: { p: ChannelProfile; isVisitor: boolean }) {
  const { t } = useI18n();
  const auth = useAuth();
  const [state, setState] = createSignal<"idle" | "pending" | "done">("idle");
  // Handed to ModalHost so a half-written DM survives navigation. The scope
  // carries the recipient, so DMs to two different people are two composers
  // with two drafts rather than one that overwrites the other.
  const openDm = (r: {
    xid: string; name: string; nick: string; photo?: string;
  }) =>
    openComposer({
      kind: "dm",
      scope: `dm:new:${r.xid}`,
      title: t("editor.dm_new_message"),
      props: {
        profileUid: auth()!.uid,
        scopeKey: `dm:new:${r.xid}`,
        initialRecipients: [{
          type: "c",
          xid: r.xid,
          id: r.xid,
          name: r.name,
          nick: r.nick,
          link: r.nick,
          photo: r.photo,
        }],
      },
    });

  const nick = () => props.p.xchan_addr || props.p.channel_address;
  const connected = () => props.p.is_connected || state() === "done";
  // A just-sent request is pending too, until the other side approves it.
  const pending = () => props.p.is_pending || state() === "done";

  async function handleConnect() {
    if (state() !== "idle") return;
    setState("pending");
    try {
      await addConnection(nick());
      setState("done");
    } catch {
      setState("idle");
    }
  }

  const base = "shrink-0 px-4 py-1.5 text-sm font-medium rounded-lg border transition-colors";
  const connectedCls = "border-rim text-muted cursor-default";
  // Same treatment the connections list gives its "Pending" badge.
  const pendingCls = "border-transparent bg-accent-muted text-accent cursor-default";
  const connectCls = "border-accent bg-accent text-accent-fg hover:opacity-80";

  return (
    <Show
      when={!connected()}
      fallback={
        <div class="flex items-center gap-2">
          <span class={`hz-connect ${base} ${pending() ? pendingCls : connectedCls}`}>
            {pending() ? t("connection.pending") : t("channel.connected")}
          </span>
          {/* No DM while the request is unapproved — post_mail isn't granted
              until they accept, so the send would be dropped on their hub. */}
          <Show when={props.p.is_connected && !pending() && !props.isVisitor && props.p.channel_hash && auth()?.uid}>
            <IconButton label={t("ui.send_dm")} class="shrink-0" onClick={() =>
                openDm({
                  xid: props.p.channel_hash!,
                  name: props.p.channel_name,
                  nick: nick(),
                  photo: props.p.channel_photo_l,
                })
              }>
              <MdOutlineMail size={16} />
            </IconButton>
          </Show>
        </div>
      }
    >
      <Show
        when={!props.isVisitor}
        // Remote visitors follow from their own hub (core rconnect_url);
        // no button for anonymous viewers, matching core's profile sidebar.
        fallback={
          <Show when={props.p.connect_url}>
            <a href={props.p.connect_url} class={`${base} ${connectCls}`}>
              {t("channel.connect")}
            </a>
          </Show>
        }
      >
        <Button size="sm" onClick={handleConnect} disabled={state() === "pending"}>
          {t("channel.connect")}
        </Button>
      </Show>
    </Show>
  );
}

function ProfileSkeleton(props: { full?: boolean }) {
  return (
    <Card raised class={`${props.full ? "hz-profile-full" : "hz-nameplate"} overflow-hidden`} aria-hidden="true">
      <div class="hz-profile-cover relative bg-overlay" style="aspect-ratio: 3 / 1;">
        <div class="absolute -bottom-10 left-5">
          <Skeleton rounded="full" class="hz-avatar hz-profile-avatar w-20 h-20 ring-4 ring-surface" />
        </div>
      </div>
      <div class="hz-profile-namerow pt-12 px-5 pb-5 flex items-start justify-between gap-3">
        <div class="space-y-2">
          <div class="hz-profile-name"><Skeleton tone="overlay" class="h-5 w-36" /></div>
          <div class="hz-profile-addr"><Skeleton tone="overlay" class="h-3.5 w-44" /></div>
        </div>
      </div>
    </Card>
  );
}
