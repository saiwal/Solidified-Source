---
name: feedback_edit_src_not_core
description: Always edit PHP source files in hubzilla-spa/src/Api/, never in the deployed core directory
metadata:
  type: feedback
---

Always edit PHP files at `hubzilla-spa/src/Api/` (e.g. `src/Api/Handlers/Admin.php`, `src/Api/Response.php`). Never edit the deployed copy at `hz-ddev/core/extend/theme/utsukta-themes/solidified/Api/`.

**Why:** The Vite build uses `vite-plugin-static-copy` to copy `src/Api/` into the deployed theme directory on every build. Any edits made directly to the deployed copy are silently overwritten by the next build.

**How to apply:** Before touching any PHP file, confirm the path starts with `hubzilla-spa/src/Api/`. If you find yourself about to edit a path containing `hz-ddev/core/`, stop and find the corresponding source file instead.
