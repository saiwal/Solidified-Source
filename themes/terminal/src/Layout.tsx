// Terminal overlay of src/Layout.tsx (srcShadow swaps it in for
// THEME=terminal): the shared shell with a top bar instead of the left rail
// and a key line at the bottom.
// ./index.css turns the bar into a prompt line; what it prints there (where
// you are, the words and keys of the controls) is written on <html> here.
import type { ParentProps } from "solid-js";
import { useLocation } from "@solidjs/router";
import { useNavViewer } from "@utsukta/spa-core/store/nav-store";
import { useSubjectNick } from "@utsukta/spa-core/store/site-config";
import AppShell from "@/shared/views/layout/AppShell";
import { pagePrimary } from "@/shared/views/layout/PageActions";
import TopBar from "@/shared/views/layout/TopBar";
import StatusLine from "./StatusLine";
import { keyVars, rootText } from "./key-vars";
import { termPath } from "./term-path";
import "./scheme-lock";

export default function Layout(props: ParentProps) {
  const location = useLocation();
  const subject = useSubjectNick();
  const viewer = useNavViewer();
  keyVars();
  rootText(() => {
    const me = viewer()?.nick ?? "";
    const primary = pagePrimary();
    return {
      "term-path": termPath(location.pathname, subject(), me),
      "term-nick": me,
      // An empty page says what fills it.
      ...(primary && { "term-primary": primary.label }),
    };
  });
  return (
    <AppShell top={(chrome) => <TopBar chrome={chrome} />} bottom={() => <StatusLine />}>
      {props.children}
    </AppShell>
  );
}
