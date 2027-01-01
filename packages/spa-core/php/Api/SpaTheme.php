<?php
// Api/SpaTheme.php
namespace Utsukta\SpaCore\Api;

use Zotlabs\Extend\Route;
use Zotlabs\Lib\Config;

// Exactly one enabled spa-core theme owns the /spa route and the shared hooks.
// Core's Router include_once()s *every* route matching 'spa', and each theme's
// mod/spa.php declares the same Zotlabs\Module\Spa class, so two registered
// routes is a fatal on every /spa request; two hook sets would double every
// push/chatfed/forum notification. The owner is whoever holds the route; on
// its disable, ownership passes to the next enabled theme that ships mod/spa.php;
// if its folder is deleted instead, that happens on the next page render
// (claim). The other themes use the owner's /spa and hooks.
// Hook functions follow the build's slug rewrite: <theme>_<fn> in hooks/<file>.php.
final class SpaTheme
{
    // [hook, hooks/<file>.php, <theme>_<fn>]
    private const HOOKS = [
        ['enotify_store_end', 'webpush', 'webpush_send'],
        ['enotify_store_end', 'notifyrace', 'notify_race_cleanup'],
        ['spa_webpush', 'webpush', 'webpush_send'],
        ['chat_post', 'chatfed', 'chatfed_chat_post'],
        ['daemon_addon', 'chatfed', 'chatfed_daemon'],
        ['post_remote', 'quotes', 'quote_post_remote'],
        ['post_remote_update', 'quotes', 'quote_post_remote'],
        ['item_stored', 'forumnotify', 'forum_item_stored'],
        ['encode_person', 'chatids', 'chatids_encode_person'],
        ['cron', 'cartsubs', 'cartsubs_cron'],
        ['collect_public_recipients', 'grouponly', 'grouponly_collect'],
        ['permissions_list', 'articleperms', 'articleperms_permissions_list'],
        // The live layer: each returns at once unless Admin → Live is on and the sidecar runs.
        ['chat_post', 'live', 'live_chat_post'],
        ['item_stored', 'live', 'live_item_stored'],
        ['enotify_store_end', 'live', 'live_notify'],
        ['create_identity', 'navdefaults', 'navdefaults_create_identity'],
    ];

    public static function owner(): ?string
    {
        return self::routed()[0] ?? null;
    }

    /** Every theme holding a /spa route: one, unless an older release left more. */
    private static function routed(): array
    {
        $t = [];
        foreach (Route::get() as $r) {
            if (is_array($r) && ($r[1] ?? '') === 'spa'
                && preg_match('#^view/theme/([^/]+)/mod/spa\.php$#', $r[0], $m))
                $t[] = $m[1];
        }
        return $t;
    }

    /** The first of these themes that is there to answer /spa. */
    private static function firstOnDisk(array $themes): ?string
    {
        foreach ($themes as $t)
            if (is_file("view/theme/$t/mod/spa.php")) return $t;
        return null;
    }

    public static function enable(string $me): void
    {
        $all = self::routed();
        // An owner removed from disk without being disabled doesn't count.
        $o = self::firstOnDisk($all) ?? $me;
        // Re-enabling the owner re-registers too, picking up hooks added since.
        if ($o === $me || count($all) > 1) self::set($o, true);
    }

    /**
     * <theme>_init, every page a spa-core theme renders: puts the route right
     * when its owner's folder is gone or two themes hold it. sync() can't, as
     * /spa itself doesn't answer then. False: no theme is enabled to answer it.
     */
    public static function claim(): bool
    {
        $all = self::routed();
        $o = self::firstOnDisk($all);
        if ($o !== null && count($all) === 1) return true;
        $o ??= self::firstOnDisk(self::allowed());
        if ($o !== null) self::set($o, true);
        return $o !== null;
    }

    private static function allowed(): array
    {
        return array_map('trim', explode(',', (string) Config::Get('system', 'allowed_themes', '')));
    }

    public static function disable(string $me): void
    {
        if (self::owner() !== $me) return;
        self::set($me, false);
        // Admin/Themes saves allowed_themes *after* this runs, so it still lists $me.
        $next = self::firstOnDisk(array_diff(self::allowed(), [$me]));
        if ($next !== null) self::set($next, true);
    }

    /**
     * Router::dispatch, every /spa request: registers the table again when an
     * update changed it or the rows no longer match it, so nobody has to
     * re-enable the theme. The new hooks fire from the next request on (core
     * loaded them before this ran).
     */
    public static function sync(): void
    {
        $o = self::owner();
        // Only the owner's own copy may judge: another theme's older table would fight it.
        if ($o === null || !str_contains(__DIR__, "/$o/")) return;
        if (Config::Get('spa', 'hooks_sig') !== self::sig($o) || !self::intact($o)) self::set($o, true);
    }

    /**
     * Every shared hook is registered, and only by $t. Core deletes a row when
     * it fires while its file is missing (a theme update in progress).
     * App::$hooks is this request's copy of the table, so no query.
     */
    private static function intact(string $t): bool
    {
        foreach (self::HOOKS as [$hook, $file, $fn]) {
            $path = "view/theme/$t/hooks/$file.php";
            $mine = false;
            foreach (\App::$hooks[$hook] ?? [] as [$f, $x]) {
                if ($f === $path && $x === "{$t}_$fn") $mine = true;
                elseif (!str_starts_with($f, "view/theme/$t/") && self::isShared($hook, $f, $x)) return false;
            }
            // Without its file core would only delete the row again.
            if (!$mine && is_file($path)) return false;
        }
        return true;
    }

    /** Whether a hook row is some theme's copy of a row in HOOKS. */
    private static function isShared(string $hook, string $file, string $fn): bool
    {
        return preg_match('#^view/theme/([^/]+)/hooks/([^/]+)\.php$#', $file, $m)
            && str_starts_with($fn, "$m[1]_")
            && in_array([$hook, $m[2], substr($fn, strlen($m[1]) + 1)], self::HOOKS, true);
    }

    private static function sig(string $t): string
    {
        return md5($t . json_encode(self::HOOKS));
    }

    private static function set(string $t, bool $on): void
    {
        $on ? Route::register("view/theme/$t/mod/spa.php", 'spa')
            : Route::unregister("view/theme/$t/mod/spa.php", 'spa');
        if ($on) {
            foreach (self::routed() as $o)
                if ($o !== $t) Route::unregister("view/theme/$o/mod/spa.php", 'spa');
        }
        $keep = [];
        foreach (self::HOOKS as [$hook, $file, $fn]) {
            $row = [$hook, "view/theme/$t/hooks/$file.php", "{$t}_$fn"];
            if ($on) {
                register_hook(...$row);
                $keep[] = $row;
            }
        }
        // Everything else under the theme's hooks/: all of it on disable, rows
        // since dropped from the table on enable. And any other theme's copy of
        // a shared hook, or it would fire twice.
        foreach (q("SELECT * FROM hook WHERE file LIKE '%s'", dbesc('view/theme/%/hooks/%')) ?: [] as $h) {
            $drop = str_starts_with($h['file'], "view/theme/$t/")
                ? !in_array([$h['hook'], $h['file'], $h['fn']], $keep, true)
                : $on && self::isShared($h['hook'], $h['file'], $h['fn']);
            if ($drop) q("DELETE FROM hook WHERE id = %d", intval($h['id']));
        }
        // Seeds write_articles from write_pages and write_cards' limit row; insert-only, so safe on every enable.
        if (!$on) return;
        ArticlePerms::migrate();
        Config::Set('spa', 'hooks_sig', self::sig($t));   // last: a failed run is retried
    }
}
