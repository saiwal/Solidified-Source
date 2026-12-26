// Gazette overlay of src/Layout.tsx (srcShadow swaps it in for THEME=gazette):
// the shared shell with the masthead over the top bar, which index.css sets as
// the section nav, instead of the left rail.
import type { ParentProps } from "solid-js";
import AppShell from "@/shared/views/layout/AppShell";
import TopBar from "@/shared/views/layout/TopBar";
import Masthead from "./Masthead";

export default function Layout(props: ParentProps) {
  return (
    <AppShell top={(chrome) => <><Masthead chrome={chrome} /><TopBar chrome={chrome} /></>}>
      {props.children}
    </AppShell>
  );
}
