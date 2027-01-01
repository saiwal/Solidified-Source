import { useSearchParams } from "@solidjs/router";
import { useI18n } from "@utsukta/spa-core/i18n";
import { helpable } from "@utsukta/spa-core/lib/helpable";
import SubPageContent from "@/shared/views/SubPageContent";
import { Card } from "@ui/Card";
import { TabPanel, Tabs } from "@ui/Tabs";
import { Show } from "solid-js";
import OwnNav from "./OwnNav";
import VisitorTabs from "./VisitorTabs";

/** What your nav shows you, and what it shows visitors of your channel. */
export default function NavigationSection() {
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const tab = () => (params.tab === "visitors" ? "visitors" : "own");
  return (
    <SubPageContent title={t("settings.title_navigation")} description={t("settings.desc_navigation")}>
      <Card class="p-3 sm:p-4">
        <Tabs
          id="nav-settings"
          class="mb-3 px-1.5"
          label={t("settings.title_navigation")}
          value={tab()}
          onChange={(v) => setParams({ tab: v === "visitors" ? v : undefined }, { replace: true })}
          items={[
            { value: "own", label: t("settings.nav_tab_own") },
            { value: "visitors", label: t("settings.nav_tab_visitors") },
          ]}
        />
        <TabPanel tabs="nav-settings" value={tab()}>
          <Show when={tab() === "visitors"} fallback={<OwnNav />}>
            <div ref={helpable(() => "settings.channel-tabs")}><VisitorTabs /></div>
          </Show>
        </TabPanel>
      </Card>
    </SubPageContent>
  );
}
