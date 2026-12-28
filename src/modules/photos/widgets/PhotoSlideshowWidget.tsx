// Random photo slideshow (config: { album, interval }): picks a random photo
// every `interval` seconds from one album or the whole channel. multiInstance.

import { createSignal, Show, createEffect } from "solid-js";
import { createQueryResource } from "@utsukta/spa-core/lib/createQueryResource";
import type { WidgetProps } from "@utsukta/spa-core/types/module.types";
import { usePageNick } from "@utsukta/spa-core/store/site-config";
import { fetchPhotoAlbum, fetchPhotoSummary } from "../api/api";
import { WidgetShell } from "@ui/WidgetShell";

export default function PhotoSlideshowWidget(props: WidgetProps) {
  const nick = usePageNick();
  const album = () => String(props.config?.album ?? "");
  const interval = () => Math.max(2, Number(props.config?.interval ?? 10)) * 1000;

  const [data] = createQueryResource(
    "photo-slideshow",
    () => (nick() ? { nick: nick(), album: album() } : null),
    async (p) =>
      p.album ? (await fetchPhotoAlbum(p.nick, p.album)).photos : await fetchPhotoSummary(p.nick),
    { keepPrevious: false },
  );

  const [idx, setIdx] = createSignal(0);
  const [paused, setPaused] = createSignal(false);
  const photos = () => data() ?? [];
  const current = () => photos()[idx() % Math.max(1, photos().length)];

  createEffect(() => [photos().length, paused(), interval()] as const, ([n, isPaused, ms]) => {
    if (n < 2 || isPaused) return;
    const id = setInterval(() => setIdx(Math.floor(Math.random() * n)), ms);
    return () => clearInterval(id);
  });

  return (
    <Show when={current()}>
      {(photo) => (
        <WidgetShell>
        <div
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          onFocusIn={() => setPaused(true)}
          onFocusOut={() => setPaused(false)}
          onTouchStart={() => setPaused(true)}
          onTouchEnd={() => setPaused(false)}
          onTouchCancel={() => setPaused(false)}>
          <a href={`/photos/${nick()}/image/${photo().resource_id}`} class="block">
            <img
              src={photo().src}
              alt={photo().title || photo().filename}
              class={`w-full aspect-square object-contain bg-elevated transition-opacity duration-500
                     ${photo().is_nsfw ? "blur-lg scale-110" : ""}`}
              loading="lazy"
            />
          </a>
          <Show when={photo().title}>
            <p class="px-3 py-2 text-xs text-muted truncate">{photo().title}</p>
          </Show>
        </div>
        </WidgetShell>
      )}
    </Show>
  );
}
