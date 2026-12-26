import { Show, For, createEffect } from "solid-js";
import { usePageNick } from '@utsukta/spa-core/store/site-config';
import { tab, switchTab, loading, loadCatalog, selectedOrder } from '../store';
import { CatalogGrid, CartContents, MyOrders } from '../views/Shop';
import { MyShop, OrderDetail } from '../views/Seller';
import { Skeleton } from "@ui/Skeleton";

export default function CartContentWidget() {
  const pageNick = usePageNick();

  createEffect(() => pageNick() ?? '', (n) => {
    if (n) loadCatalog(n);
  });

  return (
    <div class="max-w-3xl mx-auto">
      <Show when={loading()}>
        <CatalogSkeleton />
      </Show>
      <Show when={!loading() && tab() === 'catalog'}>
        <CatalogGrid />
      </Show>
      <Show when={!loading() && tab() === 'cart'}>
        <CartContents onBrowse={() => switchTab('catalog')} />
      </Show>
      <Show when={tab() === 'purchases'}>
        <MyOrders />
      </Show>
      <Show when={tab() === 'orders'}>
        <Show when={selectedOrder() !== null}>
          <OrderDetail />
        </Show>
        <Show when={selectedOrder() === null}>
          <MyShop />
        </Show>
      </Show>
    </div>
  );
}


// ── Skeleton ──────────────────────────────────────────────────────────────────

const SKELETON_HEIGHTS = ['h-28', 'h-40', 'h-24', 'h-48', 'h-32', 'h-36'];

function CatalogSkeleton() {
  return (
    // Shop.tsx's entries, hooks included
    <div class="hz-shop columns-1 sm:columns-2 lg:columns-3 gap-4" aria-hidden="true">
      <For each={SKELETON_HEIGHTS}>
        {(h) => (
          <div class="hz-shop-entry break-inside-avoid mb-4 bg-elevated border border-rim rounded-2xl p-4 flex flex-col gap-3">
            <Skeleton rounded="xl" tone="surface" class={`hz-shop-photo w-full ${h}`} />
            <div class="hz-shop-text space-y-2">
              <div class="hz-shop-name"><Skeleton tone="surface" class="h-4 w-32 max-w-full" /></div>
              <div class="hz-shop-price"><Skeleton tone="surface" class="h-4 w-16" /></div>
            </div>
            <Skeleton rounded="lg" tone="surface" class="hz-shop-buy w-full h-9" />
          </div>
        )}
      </For>
    </div>
  );
}
