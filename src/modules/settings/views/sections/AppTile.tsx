import type { JSX } from "@solidjs/web";

/** The square an app's icon sits on, in Settings → Integrations and Navigation. `off` = not in use. */
export default function AppTile(props: { off?: boolean; children: JSX.Element }) {
  return (
    <span class={`grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-lg bg-elevated text-txt transition-opacity ${props.off ? "opacity-50" : ""}`}>
      {props.children}
    </span>
  );
}
