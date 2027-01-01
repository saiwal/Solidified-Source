<?php
namespace Utsukta\SpaCore\Api;

/**
 * Links a channel adds itself: to its own nav (pconfig spa/nav_links) and,
 * separately, to the tabs its visitors get (`links` in spa/channel_tabs).
 * Each is {id, name, url}. Among the tabs a url may also be "menu:<name>", one
 * of the channel's webpage menus: the form that nests one menu in another.
 */
final class NavLinks
{
    /** + id = the link's nav path. Favorites, groups, hiding and order all go by path, so they take links as they are. */
    public const PATH = '/nav-link/';

    /** The well-formed ones of a client's or a stored list; with $menus, a menu is well-formed too. */
    public static function clean($raw, bool $menus = false): array
    {
        $out = [];
        foreach (is_array($raw) ? $raw : [] as $l) {
            $id = is_string($l['id'] ?? null) ? $l['id'] : '';
            $name = is_string($l['name'] ?? null) ? mb_substr(trim(notags($l['name'])), 0, 60) : '';
            $url = self::url($l['url'] ?? null);
            if ($menus && ($menu = self::menu($l['url'] ?? null)) !== '') $url = "menu:$menu";
            if (preg_match('/^l[a-z0-9]{1,20}$/', $id) && $name !== '' && $url !== '' && count($out) < 50)
                $out[$id] = ['id' => $id, 'name' => $name, 'url' => $url];
        }
        return array_values($out);
    }

    /** A path on this hub, or an http(s) address anywhere else; '' = neither. */
    public static function url($raw): string
    {
        $url = is_string($raw) ? trim($raw) : '';
        // "example.org/page" as people type it ("example.org:8080" has no scheme either).
        if ($url !== '' && !preg_match('#^(/|[a-z][a-z0-9+.-]*:(?!\d))#i', $url)) $url = "https://$url";
        if (preg_match('#^' . preg_quote(z_root(), '#') . '(?=[/?\#]|$)(.*)$#i', $url, $m))
            $url = str_starts_with($m[1], '/') ? $m[1] : "/$m[1]";
        // "//host" and "/\host" would leave the hub.
        return strlen($url) <= 2000 && preg_match('#^(/(?!/)|https?://[^\s<>"\\\\/?\#]+)[^\s<>"\\\\]*$#i', $url) ? $url : '';
    }

    /** The menu a url of the form "menu:<name>" names; '' = not one. */
    public static function menu($raw): string
    {
        return is_string($raw) && preg_match('/^menu:\s*(\S[^\x00-\x1f]{0,254})$/iu', trim($raw), $m) ? $m[1] : '';
    }

    /** The links in the channel's own nav. */
    public static function own(int $uid): array
    {
        return self::clean(json_decode((string) get_pconfig($uid, 'spa', 'nav_links', ''), true));
    }

    /** Saves a clean list; one that is gone leaves the favorites and the hidden ones too. */
    public static function saveOwn(int $uid, array $links): void
    {
        if ($links) set_pconfig($uid, 'spa', 'nav_links', json_encode($links));
        else del_pconfig($uid, 'spa', 'nav_links');
        $have = array_column($links, 'id');
        foreach (['pinned_paths', 'nav_hidden'] as $k) {
            $paths = self::paths($uid, $k);
            $keep = array_values(array_filter($paths, fn($p) => self::knows($p, $have)));
            if ($keep !== $paths) set_pconfig($uid, 'spa', $k, json_encode($keep));
        }
    }

    /** False for the path of a link that isn't one of these. */
    public static function knows(string $path, array $ids): bool
    {
        return !str_starts_with($path, self::PATH) || in_array(substr($path, strlen(self::PATH)), $ids, true);
    }

    /** A list of nav paths in pconfig spa/<key>. */
    public static function paths(int $uid, string $key): array
    {
        $paths = json_decode((string) get_pconfig($uid, 'spa', $key, '[]'), true);
        return array_values(array_filter(is_array($paths) ? $paths : [], 'is_string'));
    }
}
