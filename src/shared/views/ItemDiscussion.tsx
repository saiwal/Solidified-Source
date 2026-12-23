// What follows an article or a card on its page: the posts' own action row,
// reply box and comments (PostCard in `host` mode), over a thread the page has
// already fetched whole. Writes are optimistic and hand over to `onReload()`'s
// data, or roll back on their own when the request fails.
import { action, createMemo, createOptimistic, createOptimisticStore } from "solid-js";
import type { Post } from "@utsukta/spa-core/types/post.types";
import { buildThreadTree, REACTION_VERBS, type ThreadNode } from "@utsukta/spa-core/lib/thread";
import {
  apiDeleteItem, apiEditItem, apiToggleDislike, apiToggleLike,
} from "@utsukta/spa-core/lib/item-api";
import { useCommentOrder } from "@utsukta/spa-core/store/comment-order";
import { useThreadMode } from "@utsukta/spa-core/store/thread-mode";
import { useNavViewer } from "@utsukta/spa-core/store/nav-store";
import { sanitizeHtml } from "@utsukta/spa-core/lib/sanitize";
import { bbcodeDisplay } from "@utsukta/spa-core/lib/renderBody";
import { approveModerationItem, dropModerationItem } from "@/modules/moderate/api";
import { findNode, tempCommentNode } from "@/shared/stream/store/actions-store";
import PostCard, { type PostCardHost } from "@/shared/stream/components/PostCard";
import type { StreamHandlers } from "@/shared/stream/types";
import type { CreatedComment } from "@/shared/editor/composers/CommentComposer";

type Override = Partial<Pick<ThreadNode,
  "viewerLiked" | "viewerDisliked" | "likeCount" | "dislikeCount">>;

export default function ItemDiscussion(props: {
  item: Post;
  comments: Post[];
  /** Refetch the page's query; resolves once the new data has landed. */
  onReload: () => Promise<unknown>;
  host: PostCardHost;
}) {
  const threadMode = useThreadMode();
  const order = useCommentOrder();
  const navViewer = useNavViewer();

  const [comments, setComments] = createOptimisticStore(() => props.comments, [] as Post[]);
  const [overrides, setOverrides] = createOptimistic<Record<string, Override>>({});

  const applyOverrides = (n: ThreadNode): ThreadNode => ({
    ...n, ...overrides()[n.mid], children: n.children.map(applyOverrides),
  });

  // Reaction rows (Like/Announce/…) ride along in the comments payload.
  const tree = createMemo((): ThreadNode => {
    const real = comments.filter((c) => !REACTION_VERBS.has(c.verb ?? ""));
    const sign = order() === "newest_first" ? -1 : 1;
    const children = threadMode()
      ? buildThreadTree(real, order())
      : real.map((c) => ({ ...c, children: [] })).sort((a, b) => sign * a.created.localeCompare(b.created));
    return { ...props.item, children };
  });
  const node = createMemo(() => applyOverrides(tree()));
  const find = (mid: string) => findNode([node()], mid);

  const react = action(function* (mid: string, patch: (n: ThreadNode) => Override, call: (uuid: string) => Promise<unknown>) {
    const n = find(mid);
    if (!n?.uuid) return;
    const change = patch(n);
    setOverrides((prev) => ({ ...prev, [mid]: { ...prev[mid], ...change } }));
    try {
      yield call(n.uuid);
    } catch {
      return; // the optimistic value reverts with the action
    }
    yield props.onReload();
  });

  // The composer has already posted it: show it at once, then refetch so the
  // stored comment replaces the stand-in.
  const addComment = action(function* (parentMid: string, body: string, created?: CreatedComment) {
    const { mid, profileUid } = props.item;
    const temp = tempCommentNode(parentMid, body, navViewer(), { ...created, profileUid, parent_mid: mid });
    setComments((s) => { s.push(temp); });
    yield props.onReload();
  });

  // Errors propagate to PostCard, which reports them.
  const deleteComment = action(function* (mid: string) {
    const n = find(mid);
    if (!n?.uuid) return;
    setComments((s) => { const i = s.findIndex((c) => c.mid === mid); if (i >= 0) s.splice(i, 1); });
    yield apiDeleteItem(n.uuid);
    yield props.onReload();
  });

  const editComment = action(function* (mid: string, payload: Parameters<typeof apiEditItem>[1]) {
    const n = find(mid);
    if (!n?.uuid) return;
    setComments((s) => {
      const c = s.find((x) => x.mid === mid);
      if (c) Object.assign(c, { body: sanitizeHtml(bbcodeDisplay(payload.body)), rawBody: payload.body });
    });
    yield apiEditItem(n.uuid, payload);
    yield props.onReload();
  });

  const handlers: StreamHandlers = {
    onLike: (mid) => void react(mid, (n) => ({
      viewerLiked: !n.viewerLiked, likeCount: n.likeCount + (n.viewerLiked ? -1 : 1) }), apiToggleLike),
    onDislike: (mid) => void react(mid, (n) => ({
      viewerDisliked: !n.viewerDisliked, dislikeCount: n.dislikeCount + (n.viewerDisliked ? -1 : 1) }), apiToggleDislike),
    onRepeat: () => {},
    localThread: true,
    onComment: (parentMid, body, _name, _avatar, created) => void addComment(parentMid, body, created),
    onLoadComments: async () => {},
    onDelete: (mid) => deleteComment(mid),
    onEdit: (mid, payload) => editComment(mid, payload),
    onApprove: async (iid) => { await approveModerationItem(iid); await props.onReload(); },
    onReject: async (iid) => { await dropModerationItem(iid); await props.onReload(); },
  };

  return <PostCard post={node()} handlers={handlers} initiallyExpanded host={props.host} />;
}
