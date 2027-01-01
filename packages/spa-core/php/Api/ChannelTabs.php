<?php
namespace Utsukta\SpaCore\Api;

use Utsukta\SpaCore\Api\Handlers\Links;

/**
 * The tabs a channel shows its visitors: which of those it could offer, and in
 * what order, is the owner's own list (Settings → Channel tabs; pconfig
 * spa/channel_tabs {order, hidden}, both tab ids), separate from the owner's
 * nav. Hiding a tab only takes the link away: the permissions of the page
 * behind it decide who gets in, and a visitor without them never sees the tab.
 */
class ChannelTabs
{
    /** Tab id → appRoot() of the app behind it; the others have no app. */
    private const APPS = [
        'articles-tab' => 'articles', 'cards-tab' => 'cards',
        'photos' => 'photos', 'files' => 'cloud', 'calendar' => 'cdav/calendar',
        'webpages' => 'webpages', 'wiki' => 'wiki',
    ];

    /** The channel itself: always there. */
    private const LOCKED = 'stream';

    /**
     * Every tab the channel could show, in the owner's order.
     * `perm` is what an observer needs to see it ('' = nothing).
     *
     * @return array<int, array{id: string, url: string, icon: string, perm: string, shown: bool}>
     */
    public static function all(int $uid, string $nick): array
    {
        $tab = fn($id, $path, $icon, $perm = '') =>
            ['id' => $id, 'url' => z_root() . '/' . $path, 'icon' => $icon, 'perm' => $perm];
        $tabs = [
            $tab('stream', "channel/$nick", 'home'),
            $tab('profile', "profile/$nick", 'person', 'view_profile'),
            $tab('articles-tab', "articles/$nick", 'articles', 'view_stream'),
            $tab('cards-tab', "cards/$nick", 'cards', 'view_pages'),
            $tab('photos', "photos/$nick", 'image', 'view_storage'),
            $tab('files', "cloud/$nick", 'folder', 'view_storage'),
            $tab('calendar', "cal/$nick", 'calendar', 'view_stream'),
            // A visitor's DMs with this channel and the rooms it lets them
            // into. Anonymous visitors get it too — the route sends them to log in.
            $tab('messenger', "messenger/$nick", 'chat'),
            $tab('webpages', "page/$nick/home", 'webpages'),
            $tab('wiki', "wiki/$nick", 'wiki'),
        ];
        // Graph is an SPA frontend feature, not a Hubzilla app: the tab needs
        // the owner's Settings → Integrations switch.
        if (Links::enabledFor($uid))
            $tabs[] = $tab('graph', "graph/$nick", 'graph');
        if (get_pconfig($uid, 'cart-manualcat', 'skulist'))
            $tabs[] = $tab('shop', "cart/$nick", 'cart');

        $installed = self::installedRoots($uid);
        $tabs = array_filter($tabs, fn($t) =>
            !isset(self::APPS[$t['id']]) || isset($installed[self::APPS[$t['id']]]));

        $set = self::setting($uid, $installed);
        return self::arrange(array_values($tabs), $set['order'], $set['hidden']);
    }

    /** What an observer with these permissions (get_all_perms()) sees. */
    public static function visible(int $uid, string $nick, array $perms): array
    {
        $out = [];
        foreach (self::all($uid, $nick) as $t) {
            if ($t['shown'] && ($t['perm'] === '' || !empty($perms[$t['perm']])))
                $out[] = ['id' => $t['id'], 'url' => $t['url'], 'icon' => $t['icon']];
        }
        return $out;
    }

    /** Sorted by the saved ids (a tab they don't name goes last), each marked shown or not. */
    public static function arrange(array $tabs, array $order, array $hidden): array
    {
        $at = array_flip($order);
        usort($tabs, fn($a, $b) => ($at[$a['id']] ?? PHP_INT_MAX) <=> ($at[$b['id']] ?? PHP_INT_MAX));
        return array_map(fn($t) => $t + [
            'shown' => $t['id'] === self::LOCKED || !in_array($t['id'], $hidden, true),
        ], $tabs);
    }

    public static function save(int $uid, array $order, array $hidden): void
    {
        $ids = fn($list) => array_values(array_unique(array_filter($list,
            fn($id) => is_string($id) && preg_match('/^[a-z-]{1,32}$/', $id))));
        set_pconfig($uid, 'spa', 'channel_tabs', json_encode(['order' => $ids($order), 'hidden' => $ids($hidden)]));
    }

    /**
     * Before the owner's nav changes: keep the tabs as visitors see them now.
     * A channel that never saved a list still follows its nav, as all of them
     * did before the list existed.
     */
    public static function detachFromNav(int $uid): void
    {
        if (self::saved($uid)) return;
        $set = self::setting($uid, self::installedRoots($uid));
        self::save($uid, $set['order'], $set['hidden']);
    }

    /**
     * What tells one app's url from another's: its first path segment, two
     * under /cdav, which the Calendar and CardDAV apps share.
     */
    public static function appRoot(string $url): string
    {
        $url = str_replace(['$baseurl', z_root()], '', trim(explode(',', $url)[0]));
        $seg = explode('/', ltrim($url, '/'));
        return $seg[0] === 'cdav' ? 'cdav/' . ($seg[1] ?? '') : $seg[0];
    }

    private static function saved(int $uid): ?array
    {
        $raw = json_decode((string) get_pconfig($uid, 'spa', 'channel_tabs', ''), true);
        return is_array($raw) ? $raw : null;
    }

    /** @return array{order: string[], hidden: string[]} */
    private static function setting(int $uid, array $installed): array
    {
        $saved = self::saved($uid);
        if ($saved)
            return ['order' => (array) ($saved['order'] ?? []), 'hidden' => (array) ($saved['hidden'] ?? [])];
        $nav = self::roots(\Zotlabs\Lib\Apps::app_list($uid, false, ['nav_pinned_app', 'nav_featured_app']) ?: []);
        // Only installed ones, so a later install isn't hidden from the start.
        return ['order' => [], 'hidden' => array_keys(array_filter(self::APPS,
            fn($root) => isset($installed[$root]) && !isset($nav[$root])))];
    }

    private static function installedRoots(int $uid): array
    {
        return self::roots(q("SELECT app_url FROM app WHERE app_channel = %d AND app_deleted = 0", $uid) ?: []);
    }

    /** @return array<string, int> keyed by appRoot() */
    private static function roots(array $apps): array
    {
        return array_flip(array_map(fn($a) => self::appRoot((string) ($a['app_url'] ?? '')), $apps));
    }
}
