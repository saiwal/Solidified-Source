<?php
namespace Utsukta\SpaCore\Api;

use Utsukta\SpaCore\Api\Handlers\Nav;
use Utsukta\SpaCore\Api\Handlers\Settings;
use Zotlabs\Lib\Apps;
use Zotlabs\Lib\Config;

/**
 * The nav a new channel of this hub starts with: a copy an admin takes of
 * their own (Admin → Navigation; site Config spa/nav_defaults). Copied once,
 * not looked up: from then on the nav is the channel's own. "Reset" in
 * Settings → Navigation copies it again, which is how an older channel gets it.
 * Nav paths are stored with `$nick` where the admin's nick was.
 */
final class NavDefaults
{
    public static function get(): ?array
    {
        $d = json_decode((string) Config::Get('spa', 'nav_defaults', ''), true);
        return is_array($d) ? $d : null;
    }

    public static function clear(): void
    {
        Config::Delete('spa', 'nav_defaults');
    }

    /** Takes $uid's nav as the default, its own links only if asked: every new channel would see them. */
    public static function saveFrom(int $uid, bool $withLinks): void
    {
        $nick = self::nick($uid);
        $links = $withLinks ? NavLinks::own($uid) : [];
        $ids = array_column($links, 'id');
        $paths = fn(array $list) => array_map(fn($p) => self::swap($p, $nick, '$nick'),
            array_values(array_filter($list, fn($p) => NavLinks::knows($p, $ids))));

        $groups = Nav::groups($uid);
        $moved = (array) ($groups['apps'] ?? []);
        $moved = array_filter($moved, fn($p) => NavLinks::knows($p, $ids), ARRAY_FILTER_USE_KEY);
        $apps = [];
        foreach (self::apps($uid) as $a)
            $apps[self::swap($a['path'], $nick, '$nick')] = $a['pinned'] ? 'pinned' : ($a['featured'] ? 'shown' : 'hidden');

        Config::Set('spa', 'nav_defaults', json_encode([
            'groups' => $groups['groups'] ?? [],
            'moved'  => array_combine($paths(array_keys($moved)), $moved),
            'order'  => $paths(NavLinks::paths($uid, 'nav_order')),
            'pinned' => $paths(NavLinks::paths($uid, 'pinned_paths')),
            'hidden' => $paths(NavLinks::paths($uid, 'nav_hidden')),
            'apps'   => $apps,
            'links'  => $links,
            'saved'  => datetime_convert(),
        ]));
    }

    /** Gives $uid the hub's nav in place of its own; its own links stay. False when there is none. */
    public static function apply(int $uid): bool
    {
        if (!self::get()) return false;
        self::applyPrefs($uid);
        self::applyApps($uid);
        return true;
    }

    /** create_identity hook. The channel's apps are only installed by its first /spa/nav, so they wait for it. */
    public static function onCreate(int $uid): void
    {
        if (!self::get()) return;
        self::applyPrefs($uid);
        set_pconfig($uid, 'spa', 'nav_start', 1);
    }

    /** Nav handler, once the apps are there. */
    public static function start(int $uid): void
    {
        if (!get_pconfig($uid, 'spa', 'nav_start')) return;
        // Two first requests at once: only the one that removes the mark goes on.
        $r = q("DELETE FROM pconfig WHERE uid = %d AND cat = 'spa' AND k = 'nav_start'", $uid);
        unset(\App::$config[$uid]['spa']['nav_start']);
        if ($r && $r->rowCount()) self::applyApps($uid);
    }

    private static function applyPrefs(int $uid): void
    {
        $d = self::get();
        $nick = self::nick($uid);
        $paths = fn($list) => array_map(fn($p) => self::swap($p, '$nick', $nick), (array) $list);
        $set = function (string $k, $v) use ($uid) {
            if ($v) set_pconfig($uid, 'spa', $k, json_encode($v));
            else del_pconfig($uid, 'spa', $k);
        };
        $moved = (array) ($d['moved'] ?? []);
        $set('nav_groups', Nav::cleanGroups([
            'groups' => $d['groups'] ?? [],
            'apps'   => array_combine($paths(array_keys($moved)), $moved),
        ]));
        $set('nav_order', $paths($d['order'] ?? []));
        $set('pinned_paths', $paths($d['pinned'] ?? []));
        $set('nav_hidden', $paths($d['hidden'] ?? []));
        $links = array_column([...NavLinks::own($uid), ...NavLinks::clean($d['links'] ?? [])], null, 'id');
        NavLinks::saveOwn($uid, array_values($links));
    }

    private static function applyApps(int $uid): void
    {
        $want = self::get()['apps'] ?? [];
        $nick = self::nick($uid);
        // Visitors' tabs follow the nav until they have been saved once.
        ChannelTabs::detachFromNav($uid);
        foreach (self::apps($uid) as $a) {
            // An app the admin didn't have stays where it is.
            $to = $want[self::swap($a['path'], $nick, '$nick')] ?? null;
            if (!$to) continue;
            // app_feature() is a toggle. A favorite may be featured too or not, as Settings leaves it.
            $flip = array_keys(array_filter([
                'nav_pinned_app'   => $a['pinned'] !== ($to === 'pinned'),
                'nav_featured_app' => $to !== 'pinned' && $a['featured'] !== ($to === 'shown'),
            ]));
            foreach ($flip as $term) Apps::app_feature($uid, ['guid' => $a['guid']], $term);
            if ($flip) Settings::syncApp($uid, $a['guid']);
        }
    }

    /** @return array<int, array{guid: string, path: string, pinned: bool, featured: bool}> the installed apps */
    private static function apps(int $uid): array
    {
        $r = q("SELECT app.app_id, app.app_url, term.term FROM app
            LEFT JOIN term ON term.otype = %d AND term.oid = app.id AND term.term IN ('nav_pinned_app', 'nav_featured_app')
            WHERE app.app_channel = %d AND app.app_deleted = 0",
            intval(TERM_OBJ_APP), $uid);
        $out = [];
        foreach ($r ?: [] as $a) {
            $out[$a['app_id']] ??= ['guid' => $a['app_id'], 'path' => Nav::appPath($a['app_url']), 'pinned' => false, 'featured' => false];
            if ($a['term']) $out[$a['app_id']][$a['term'] === 'nav_pinned_app' ? 'pinned' : 'featured'] = true;
        }
        return array_values($out);
    }

    /** /wiki/<from>/… → /wiki/<to>/… */
    private static function swap(string $path, string $from, string $to): string
    {
        return preg_replace_callback('#^(/[^/]+/)' . preg_quote($from, '#') . '(?=/|$)#', fn($m) => $m[1] . $to, $path);
    }

    private static function nick(int $uid): string
    {
        return (string) (channelx_by_n($uid)['channel_address'] ?? '');
    }
}
