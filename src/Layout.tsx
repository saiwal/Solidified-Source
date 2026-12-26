import type { ParentProps } from "solid-js";
import AppShell from "@/shared/views/layout/AppShell";
import DesktopMenu from "@/shared/views/layout/DesktopMenu";

/** solidified's frame: the shared shell with the left rail. */
export default function Layout(props: ParentProps) {
  return <AppShell left={(chrome) => <DesktopMenu chrome={chrome} />}>{props.children}</AppShell>;
}
