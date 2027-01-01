import { untrack } from "solid-js";
import { useLocation, useNavigate } from "@solidjs/router";

// /directory/privacy-groups/26 → /connections/privacy-groups/26, and the list
// itself, /directory/connections?open=4 → /connections?open=4.
export default function MovedRedirect() {
  const location = useLocation();
  const navigate = useNavigate();
  // One-time read: this page only ever leaves.
  const to = untrack(() => location.pathname.replace(/^\/directory(\/connections)?/, "/connections")
    + location.search + location.hash);
  navigate(to, { replace: true });
  return null;
}
