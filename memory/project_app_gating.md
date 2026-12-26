---
name: project-app-gating
description: Two patterns for gating UI on Hubzilla installed apps — whole-module via appName, and in-component via useInstalledApps()
metadata:
  type: project
---

# App Gating Patterns

There are two levels of app-install gating in this project.

## Whole-module gating — `appName` in `registerModule()`

Set `appName: "App Name"` in `registerModule()`. Routes, slots, and the nav item are all suppressed automatically.

## In-component section gating — `useInstalledApps()`

Use this when only a **section within a component** should be conditioned on an installed app:

```typescript
import { useInstalledApps } from "@/shared/store/nav-store";

const installedApps = useInstalledApps();
const affinityInstalled = () => installedApps().has("Affinity Tool");
```

Wrap the section in `<Show when={affinityInstalled()}>`.

**Known uses:**
- `StreamFiltersWidget.tsx`: Closeness/Affinity slider → `"Affinity Tool"`
- `StreamFiltersWidget.tsx`: Privacy Groups picker → `"Privacy Groups"`

**Why:** `installedApps()` returns an empty `Set` until `/api/nav` loads, so sections are visible during initial render. Use `installedApps().size > 0 && affinityInstalled()` if hide-by-default is needed.

**Documented in:** `src/docs/dev/en/module-system.txt` and `src/docs/dev/hi/module-system.txt` under "In-Component App Gating".

**How to apply:** Whenever a widget or filter section should only appear when a specific Hubzilla app is installed, use this pattern rather than `appName`.
