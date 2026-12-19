import { createSignal, Show } from "solid-js";
import { useI18n } from "@utsukta/spa-core/i18n";
import { fetchConnectionByAddress, type Connection } from "../connections/api";
import { addConnection } from "../people/api";
import { Modal, ModalPanel } from "@ui/Modal";
import { Button } from "@ui/Button";
import { Input } from "@ui/Field";
import { Spinner } from "@ui/Spinner";

// "Add connection": one address field. Shared by the Connections page and
// HQ's quick actions; the caller decides what to do with the new connection.
export default function AddConnectionModal(props: {
  onClose: () => void;
  onAdded: (conn: Connection | null) => void;
}) {
  const { t } = useI18n();
  const [addr, setAddr] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  async function submit(e: Event) {
    e.preventDefault();
    const a = addr().trim();
    if (!a) return;
    setBusy(true);
    setError(null);
    try {
      await addConnection(a);
      // core's /follow returns no abook id; look it up by the stored xchan_addr,
      // which never carries the "@"/"acct:" people paste.
      // ponytail: a profile URL still won't match — needs an id back from the server.
      props.onAdded(await fetchConnectionByAddress(a.replace(/^(acct:|@)/i, "")));
    } catch {
      setError(t("directory.add_connection_error"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal onClose={props.onClose}>
      <ModalPanel
        size="sm"
        title={t("directory.add_connection")}
        onClose={props.onClose}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={props.onClose}>{t("ui.cancel_btn")}</Button>
            <Button size="sm" type="submit" form="add-connection-form" disabled={busy() || !addr().trim()}>
              <Show when={busy()}><Spinner size="xs" /></Show>
              {busy() ? t("directory.add_connection_connecting") : t("directory.connect")}
            </Button>
          </>
        }
      >
        <form id="add-connection-form" class="p-4 space-y-2" onSubmit={submit}>
          <Input
            class="w-full"
            autofocus
            aria-label={t("directory.add_connection_placeholder")}
            placeholder={t("directory.add_connection_placeholder")}
            value={addr()}
            onInput={(e) => { setAddr(e.currentTarget.value); setError(null); }}
          />
          <p class="text-xs text-muted">{t("directory.add_connection_hint")}</p>
          <Show when={error()}>
            <p class="text-xs text-danger-txt" role="alert">{error()}</p>
          </Show>
        </form>
      </ModalPanel>
    </Modal>
  );
}
