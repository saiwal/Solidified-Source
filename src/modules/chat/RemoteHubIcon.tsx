// src/modules/chat/RemoteHubIcon.tsx
import { MdOutlineDns } from "solid-icons/md";
import { Tooltip } from "@ui/Tooltip";

/** Marks a bookmarked room on another hub; the tooltip names that hub. */
export default function RemoteHubIcon(props: { url: string }) {
  const host = () => {
    try { return new URL(props.url, location.origin).hostname; } catch { return props.url; }
  };
  return (
    <Tooltip content={host()} class="break-words">
      <span role="img" aria-label={host()} class="shrink-0 text-muted">
        <MdOutlineDns size={14} aria-hidden="true" />
      </span>
    </Tooltip>
  );
}
