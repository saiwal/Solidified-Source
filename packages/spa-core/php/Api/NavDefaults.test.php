<?php
if (PHP_SAPI !== 'cli') exit;   // deployed into the web root by the build; never runnable over HTTP
/**
 * NavDefaults: one channel's nav becomes another's, with its own nick in the
 * paths. Uses two local channels' real apps; everything is put back at the end.
 *
 *   ddev exec php core/extend/theme/utsukta-themes/solidified/spa-core/Api/NavDefaults.test.php
 */

for ($dir = __DIR__; $dir !== '/'; $dir = dirname($dir)) {
    if (file_exists("$dir/include/cli_startup.php")) { chdir($dir); break; }
}
require_once 'include/cli_startup.php';
cli_startup();
require_once __DIR__ . '/../../vendor/autoload.php';

use Utsukta\SpaCore\Api\{ChannelTabs, NavDefaults, NavLinks};
use Zotlabs\Lib\{Apps, Config};

$fail = 0;
function check(string $what, bool $ok): void {
    global $fail;
    echo ($ok ? 'ok   ' : 'FAIL ') . $what . "\n";
    if (!$ok) $fail++;
}
$two = q("SELECT channel_id, channel_address FROM channel WHERE channel_removed = 0 AND channel_system = 0
    AND EXISTS (SELECT 1 FROM app WHERE app_channel = channel_id AND app_deleted = 0 AND app_url LIKE '%s') ORDER BY channel_id LIMIT 2", dbesc('%/photos/%'));
if (count($two ?: []) < 2) { echo "skip  needs two channels with the Photos app\n"; exit(0); }
[$a, $an] = [intval($two[0]['channel_id']), $two[0]['channel_address']];
[$b, $bn] = [intval($two[1]['channel_id']), $two[1]['channel_address']];

const KEYS = ['nav_groups', 'nav_order', 'nav_links', 'pinned_paths', 'nav_hidden', 'channel_tabs', 'nav_start'];
// app_url → [app_id, its nav terms]
$apps = function (int $uid): array {
    $out = [];
    foreach (q("SELECT app.app_id, app.app_url, term.term FROM app LEFT JOIN term ON term.otype = %d AND term.oid = app.id
        AND term.term IN ('nav_pinned_app', 'nav_featured_app') WHERE app_channel = %d AND app_deleted = 0", intval(TERM_OBJ_APP), $uid) ?: [] as $r) {
        $out[$r['app_url']] ??= [$r['app_id'], []];
        if ($r['term']) $out[$r['app_url']][1][$r['term']] = true;
    }
    return $out;
};
$flip = function (int $uid, array $to) use ($apps) {
    foreach ($apps($uid) as $url => [$guid, $terms])
        foreach (['nav_pinned_app', 'nav_featured_app'] as $t)
            if (isset($to[$url]) && isset($terms[$t]) !== isset($to[$url][1][$t])) Apps::app_feature($uid, ['guid' => $guid], $t);
};
$get = fn(int $uid, string $k) => json_decode((string) get_pconfig($uid, 'spa', $k, ''), true);
$before = [];
foreach ([$a, $b] as $u) {
    $before[$u] = ['apps' => $apps($u)];
    foreach (KEYS as $k) $before[$u][$k] = get_pconfig($u, 'spa', $k, null);
}
$default = Config::Get('spa', 'nav_defaults', '');

try {
    foreach ([$a, $b] as $u) foreach (KEYS as $k) del_pconfig($u, 'spa', $k);
    NavDefaults::clear();
    check('no default: nothing to apply', NavDefaults::apply($b) === false);
    NavDefaults::onCreate($b);
    check('no default: a new channel is left alone', !get_pconfig($b, 'spa', 'nav_start'));

    $photos = array_values(array_filter(array_keys($apps($a)), fn($u) => str_contains($u, "/photos/$an")))[0];
    $want = $apps($a);
    $want[$photos][1] = ['nav_pinned_app' => true];
    $flip($a, $want);
    NavLinks::saveOwn($a, [['id' => 'l1', 'name' => 'One', 'url' => "/wiki/$an/Rules"]]);
    set_pconfig($a, 'spa', 'nav_groups', json_encode(['groups' => [['id' => 'gmedia', 'name' => 'Media'], ['id' => 'social', 'name' => '']],
        'apps' => ["/photos/$an" => 'gmedia', '/nav-link/l1' => 'social']]));
    set_pconfig($a, 'spa', 'nav_order', json_encode(["/photos/$an", '/nav-link/l1', '/hq']));
    set_pconfig($a, 'spa', 'pinned_paths', json_encode(['/inbox', '/nav-link/l1']));

    NavDefaults::saveFrom($a, false);
    check('without links none of them is in it', !str_contains(Config::Get('spa', 'nav_defaults'), 'l1'));
    check('nor is the admin\'s nick', !str_contains(Config::Get('spa', 'nav_defaults'), "/$an"));
    NavLinks::saveOwn($b, [['id' => 'lmine', 'name' => 'Mine', 'url' => '/hq']]);
    check('applied', NavDefaults::apply($b));
    check('paths have the channel\'s own nick', $get($b, 'nav_order') === ["/photos/$bn", '/hq'] && $get($b, 'nav_groups')['apps'] === ["/photos/$bn" => 'gmedia']);
    check('favorites follow', $get($b, 'pinned_paths') === ['/inbox']);
    check('its own links stay', array_column(NavLinks::own($b), 'id') === ['lmine']);
    $state = fn($terms) => isset($terms['nav_pinned_app']) ? 'pinned' : (isset($terms['nav_featured_app']) ? 'shown' : 'hidden');
    $diff = [];
    $there = $apps($b);
    foreach ($apps($a) as $url => [, $terms]) {
        $same = str_replace("/$an", "/$bn", $url);
        if (isset($there[$same]) && $state($there[$same][1]) !== $state($terms)) $diff[] = $url;
    }
    check('every app both have is where the admin has it', !$diff);
    check('visitors\' tabs got a list of their own first', is_array($get($b, 'channel_tabs')));

    foreach (KEYS as $k) del_pconfig($b, 'spa', $k);
    $flip($b, $before[$b]['apps']);
    NavDefaults::saveFrom($a, true);
    NavDefaults::onCreate($b);
    check('a new channel has links, groups and order at once', array_column(NavLinks::own($b), 'url') === ["/wiki/$an/Rules"]
        && $get($b, 'pinned_paths') === ['/inbox', '/nav-link/l1'] && $get($b, 'nav_order')[1] === '/nav-link/l1');
    $photosB = str_replace("/$an", "/$bn", $photos);
    check('its apps wait', $state($apps($b)[$photosB][1]) === $state($before[$b]['apps'][$photosB][1]));
    NavDefaults::start($b);
    check('until its first nav', $state($apps($b)[$photosB][1]) === 'pinned' && !get_pconfig($b, 'spa', 'nav_start'));
    $flip($b, $before[$b]['apps']);
    NavDefaults::start($b);
    check('which happens once', $state($apps($b)[$photosB][1]) === $state($before[$b]['apps'][$photosB][1]));

    NavLinks::saveOwn($b, []);
    check('a deleted link leaves the favorites', $get($b, 'pinned_paths') === ['/inbox']);

    ChannelTabs::save($b, ['l9', 'stream'], [], [['id' => 'l9', 'name' => 'Shop', 'url' => 'https://example.org/']]);
    $t = ChannelTabs::visible($b, $bn, ['view_profile' => 1]);
    check('a link is a tab', $t[0] === ['id' => 'l9', 'url' => 'https://example.org/', 'icon' => 'link', 'label' => 'Shop']);
    check('only for who may see the profile', !in_array('l9', array_column(ChannelTabs::visible($b, $bn, []), 'id'), true));
    ChannelTabs::save($b, ['stream'], ['l9']);
    check('saving without links keeps them', in_array('l9', array_column(ChannelTabs::all($b, $bn), 'id'), true)
        && !in_array('l9', array_column(ChannelTabs::visible($b, $bn, ['view_profile' => 1]), 'id'), true));
} finally {
    foreach ([$a, $b] as $u) {
        foreach (KEYS as $k) $before[$u][$k] === null ? del_pconfig($u, 'spa', $k) : set_pconfig($u, 'spa', $k, $before[$u][$k]);
        $flip($u, $before[$u]['apps']);
    }
    $default ? Config::Set('spa', 'nav_defaults', $default) : NavDefaults::clear();
}
$same = true;
foreach ([$a, $b] as $u) $same = $same && array_map(fn($x) => array_keys($x[1]), $apps($u)) == array_map(fn($x) => array_keys($x[1]), $before[$u]['apps']);
check('everything is back as it was', $same);

echo $fail ? "\n$fail failed\n" : "\nall ok\n";
exit($fail ? 1 : 0);
