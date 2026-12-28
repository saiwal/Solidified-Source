// "Used in" for files and photos: the list on the item, the sheet Cloud opens,
// and the delete dialog that warns with it. API: /spa/links/usage (owner only —
// the list can name private items), so others get a plain confirmation.
import { For, Show, createMemo, createSignal, onCleanup, untrack } from "solid-js";
import { currentLocale, useI18n } from "@utsukta/spa-core/i18n";
import { createQueryResource } from "@utsukta/spa-core/lib/createQueryResource";
import { useViewerRole } from "@utsukta/spa-core/store/site-config";
import { fetchUsage, type UsageItem } from "@/modules/graph/api";
import { NodeShape } from "@/modules/graph/NodeShape";
import { Button } from "@ui/Button";
import { ListRow } from "@ui/ListRow";
import { Modal, ModalPanel } from "@ui/Modal";
import { Spinner } from "@ui/Spinner";

const SHOWN = 8;

function UsageRow(props: { item: UsageItem }) {
  const { t } = useI18n();
  const kind = () => t(`files_mod.used_${props.item.type}`) + (props.item.draft ? ` · ${t("files_mod.used_draft")}` : "");
  return (
    <ListRow
      href={props.item.url ?? undefined}
      leading={<NodeShape type={props.item.type === "block" ? "webpage" : props.item.type} draft={props.item.draft} class="mt-1.5 block" />}
      title={<span class="line-clamp-2 break-words">{props.item.title}</span>}
      meta={`${kind()} · ${new Date(props.item.edited.replace(" ", "T") + "Z").toLocaleDateString(currentLocale())}`}
    />
  );
}

export function UsedInList(props: { items: UsageItem[] }) {
  const { t } = useI18n();
  const [all, setAll] = createSignal(false);
  return (
    <>
      <ul>
        <For each={all() ? props.items : props.items.slice(0, SHOWN)}>{(i) => <li><UsageRow item={i} /></li>}</For>
      </ul>
      <Show when={!all() && props.items.length > SHOWN}>
        <Button variant="ghost" size="sm" onClick={() => setAll(true)}>
          {t("files_mod.used_show_all", { count: props.items.length })}
        </Button>
      </Show>
    </>
  );
}

const useUsage = (source: () => { hashes: string[]; at?: number } | null) =>
  createQueryResource("file-usage", source, ({ hashes }) => fetchUsage(hashes), { keepPrevious: false });

/** Section on a photo's page. */
export function UsedInSection(props: { hash: string }) {
  const { t } = useI18n();
  const [usage] = useUsage(() => ({ hashes: [props.hash] }));
  return (
    <Show when={usage()}>
      {(u) => (
        <section class="mt-4 pt-3 border-t border-rim">
          <h2 class="text-sm font-semibold text-txt">
            {t("files_mod.used_in")} <Show when={u().items.length}><span class="text-muted font-normal">· {u().items.length}</span></Show>
          </h2>
          <Show when={u().items.length} fallback={<p class="mt-1 text-xs text-muted">{t("files_mod.used_none")}</p>}>
            <div class="-mx-3"><UsedInList items={u().items} /></div>
          </Show>
        </section>
      )}
    </Show>
  );
}

interface Ask {
  name: string;
  hashes: string[];
  /** Set = a delete dialog; absent = just the list. */
  answer?: (ok: boolean) => void;
}
const [ask, setAsk] = createSignal<Ask | null>(null);

export const openUsedIn = (hash: string, name: string) => { setAsk({ hashes: [hash], name }); };

/** Ask before deleting files, folders or photos; resolves to the answer. `name` titles a single one. */
export const confirmFileDelete = (hashes: string[], name: string) =>
  new Promise<boolean>((answer) => { setAsk({ hashes, name, answer }); });

/** Shows the two above. Mounted by the Cloud and Photos content widgets. */
export function UsedInHost() {
  // Following a row leaves the page: that's a "no", and it must not reopen later.
  onCleanup(() => { untrack(ask)?.answer?.(false); setAsk(null); });
  return <Show when={ask()} keyed>{(a) => <UsedInDialog ask={a} />}</Show>;
}

function UsedInDialog(props: { ask: Ask }) {
  const { t } = useI18n();
  const role = useViewerRole();
  // One dialog per ask (keyed): its inputs never change.
  const a = untrack(() => props.ask);
  // Stamped, so the answer is never a cached one: a delete must not rest on
  // what was true before the last edit.
  const at = Date.now();
  const [usage] = useUsage(() => (role() === "owner" ? { hashes: a.hashes, at } : null));
  const close = (ok: boolean) => { setAsk(null); a.answer?.(ok); };

  const items = () => usage()?.items ?? [];
  const many = () => (usage()?.total ?? a.hashes.length) > 1;
  const more = createMemo(() => (many() ? usage()?.files.length ?? 0 : items().length) - 3);

  const title = () => !a.answer ? t("files_mod.used_in")
    : a.hashes.length > 1 ? t("files_mod.delete_title_many", { count: a.hashes.length })
    : t("files_mod.delete_title", { name: a.name });

  return (
    <Modal onClose={() => close(false)} class="z-[60]">
      <ModalPanel
        size="sm"
        title={<span class="break-words">{title()}</span>}
        description={a.answer ? undefined : a.name}
        onClose={() => close(false)}
        footer={a.answer && (
          <>
            <Button variant="ghost" size="sm" onClick={() => close(false)}>{t("files_mod.cancel")}</Button>
            <Button variant="danger" size="sm" disabled={usage.loading} onClick={() => close(true)}>
              {items().length ? t("files_mod.delete_anyway") : t("files_mod.delete")}
            </Button>
          </>
        )}
      >
        <div class="px-4 py-3 text-sm text-txt max-h-[60vh] overflow-y-auto" aria-live="polite">
          <Show when={!usage.loading} fallback={<p class="flex items-center gap-2 text-muted"><Spinner size="sm" />{t("files_mod.used_checking")}</p>}>
            <Show when={usage.error}><p class="text-warning-txt">{t("files_mod.used_failed")}</p></Show>
            <Show when={a.answer} fallback={
              <Show when={items().length} fallback={<Show when={usage()}><p class="text-muted">{t("files_mod.used_none")}</p></Show>}>
                <div class="-mx-4"><UsedInList items={items()} /></div>
              </Show>
            }>
              <Show when={items().length} fallback={<p>{t("files_mod.delete_undo")}</p>}>
                <p>
                  {many()
                    ? t("files_mod.used_warn_many", { used: usage()!.files.length, total: usage()!.total })
                    : t(items().length === 1 ? "files_mod.used_warn_one" : "files_mod.used_warn", { count: items().length })}
                </p>
                <ul class="my-2 -mx-3">
                  <Show when={many()} fallback={<For each={items().slice(0, 3)}>{(i) => <li><UsageRow item={i} /></li>}</For>}>
                    <For each={usage()!.files.slice(0, 3)}>
                      {(f) => <li><ListRow title={<span class="break-words">{f.name}</span>} meta={t("files_mod.used_count", { count: f.count })} /></li>}
                    </For>
                  </Show>
                </ul>
                <Show when={more() > 0}><p class="text-xs text-muted">{t("files_mod.used_more", { count: more() })}</p></Show>
                <p class="mt-2">{t("files_mod.delete_undo")}</p>
              </Show>
            </Show>
          </Show>
        </div>
      </ModalPanel>
    </Modal>
  );
}
