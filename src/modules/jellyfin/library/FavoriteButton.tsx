// Heart toggle, synced with Jellyfin. Optimistic — flips at once, reverts if
// the server refuses — and refreshes the Favourites tab afterwards. The state
// lives on the item itself, so every heart showing that item (sidebar player,
// full player) and the F key agree, and a restored queue remembers it.
import { createSignal } from "solid-js";
import { useQueryClient, type QueryClient } from "@utsukta/spa-core/lib/query";
import { MdFillFavorite, MdOutlineFavorite_border } from "solid-icons/md";
import { useI18n } from "@utsukta/spa-core/i18n";
import { setFavorite, type JellyfinSession, type JfItem } from "../api";
import { IconButton } from "@ui/Button";

// Items are plain objects: this tells the hearts that one of them changed
const [changed, setChanged] = createSignal(0);

export async function toggleFavorite(qc: QueryClient, s: JellyfinSession, item: JfItem): Promise<void> {
  const want = !item.UserData?.IsFavorite;
  const mark = (fav: boolean) => {
    item.UserData = { ...item.UserData, IsFavorite: fav };
    setChanged((n) => n + 1);
  };
  mark(want);
  try {
    mark(await setFavorite(s, item.Id, want));
    void qc.invalidateQueries({ queryKey: ["jellyfin", s.server, s.userId, "favorites"] });
  } catch {
    mark(!want);
  }
}

export default function FavoriteButton(props: { s: JellyfinSession; item: JfItem; size?: number }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const fav = () => (void changed(), !!props.item.UserData?.IsFavorite);

  return (
    <IconButton
      label={fav() ? t("jellyfin.unfavorite") : t("jellyfin.favorite")}
      size="sm"
      pressed={fav()}
      class={fav() ? "text-danger-txt!" : ""}
      onClick={(e: MouseEvent) => { e.stopPropagation(); void toggleFavorite(qc, props.s, props.item); }}
    >
      {fav() ? <MdFillFavorite size={props.size ?? 16} /> : <MdOutlineFavorite_border size={props.size ?? 16} />}
    </IconButton>
  );
}
