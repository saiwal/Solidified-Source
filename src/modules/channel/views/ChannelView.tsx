import { createEffect, untrack } from "solid-js";
import { useLocation, useNavigate, useParams } from "@solidjs/router";
import { useNavData } from "@utsukta/spa-core/store/nav-store";

// The channel-details card and post feed are registered as widgets in
// ../index.ts (both in the contentTop slot) and rendered by Layout.tsx's
// <Slot name="contentTop" .../> above this view — see hq/views/HqView.tsx
// for the same pattern. The feed layouts are alternatives: the user picks one
// in the widget picker, which is why they stay widgets rather than living here.
export default function ChannelView() {
  const params = useParams<{ nick?: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const nav = useNavData();

  // A visitor opening the bare channel address lands on the owner's front page.
  // Any query (?stream=1 from the Channel tab, ?mid=, a filter) means posts; the
  // search is read once per channel, so clearing a filter doesn't bounce.
  createEffect(
    () => {
      const nick = params.nick;
      if (!nick || nav.loading) return "";
      const front = nav()?.front_page ?? "";
      return front.startsWith(`/page/${nick}/`) ? front : "";
    },
    (front) => {
      if (front && !untrack(() => location.search)) navigate(front, { replace: true });
    },
  );

  return null;
}
