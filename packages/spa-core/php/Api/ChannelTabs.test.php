<?php
if (PHP_SAPI !== 'cli') exit;   // deployed into the web root by the build; never runnable over HTTP
/**
 * ChannelTabs: order, hiding, permissions, webpage menus as tabs — and that
 * changing your own nav no longer changes what visitors see. Uses the first
 * local channel's real apps; its saved list is put back at the end, and the
 * menus made here are deleted.
 *
 *   ddev exec php core/extend/theme/utsukta-themes/solidified/spa-core/Api/ChannelTabs.test.php
 */

for ($dir = __DIR__; $dir !== '/'; $dir = dirname($dir)) {
    if (file_exists("$dir/include/cli_startup.php")) { chdir($dir); break; }
}
require_once 'include/cli_startup.php';
cli_startup();
require_once __DIR__ . '/../../vendor/autoload.php';

use Utsukta\SpaCore\Api\ChannelTabs;
use Utsukta\SpaCore\Api\Handlers\Menus;

$fail = 0;
function check(string $what, bool $ok): void {
    global $fail;
    echo ($ok ? 'ok   ' : 'FAIL ') . $what . "\n";
    if (!$ok) $fail++;
}
$ids = fn($tabs) => implode(' ', array_column($tabs, 'id'));
$root = z_root();

check('root of a channel app', ChannelTabs::appRoot("$root/photos/me, $root/settings/photos") === 'photos');
check('calendar is not carddav', ChannelTabs::appRoot("$root/cdav/calendar, $root/settings/calendar") === 'cdav/calendar'
    && ChannelTabs::appRoot('$baseurl/cdav/addressbook') === 'cdav/addressbook');

$t = array_map(fn($id) => ['id' => $id], ['stream', 'photos', 'files', 'wiki']);
$a = ChannelTabs::arrange($t, ['wiki', 'photos', 'gone'], ['stream', 'photos']);
check('saved order first, the rest after', $ids($a) === 'wiki photos stream files');
check('hidden is marked, the channel itself never', array_column($a, 'shown', 'id')
    === ['wiki' => true, 'photos' => false, 'stream' => true, 'files' => true]);

$ch = q("SELECT channel_id, channel_address FROM channel WHERE channel_removed = 0 AND channel_system = 0
    AND EXISTS (SELECT 1 FROM app WHERE app_channel = channel_id AND app_deleted = 0 AND app_url LIKE '%s') ORDER BY channel_id LIMIT 1", dbesc('%/photos/%'));
if (!$ch) { echo "skip  no channel with the Photos app\n"; exit($fail ? 1 : 0); }
[$uid, $nick] = [intval($ch[0]['channel_id']), $ch[0]['channel_address']];
$before = q("SELECT v FROM pconfig WHERE uid = %d AND cat = 'spa' AND k = 'channel_tabs'", $uid);
$perms = array_fill_keys(['view_profile', 'view_stream', 'view_pages', 'view_storage'], 1);

// A menu of its own: [label, link, only for this xchan?]…
$made = [];
$menu = function (string $name, array $items) use ($uid, &$made): string {
    $made[] = $id = intval(menu_create(['menu_name' => $name, 'menu_desc' => '', 'menu_flags' => 0, 'menu_channel_id' => $uid]));
    foreach ($items as $i => [$label, $link, $for])
        q("INSERT INTO menu_item (mitem_link, mitem_desc, mitem_flags, allow_cid, allow_gid, deny_cid, deny_gid, mitem_channel_id, mitem_menu_id, mitem_order)
            VALUES ('%s', '%s', 0, '%s', '', '', '', %d, %d, %d)",
            dbesc(escape_tags($link)), dbesc(escape_tags($label)), dbesc($for ? "<$for>" : ''), $uid, $id, $i);
    return $name;
};
// "About(Team Jobs) Home": what a menu looks like, all levels.
$show = function (array $items) use (&$show): string {
    return implode(' ', array_map(fn($i) => $i['label'] . (isset($i['items']) ? '(' . $show($i['items']) . ')' : ''), $items));
};
$n = 'hztest' . bin2hex(random_bytes(4));
$reader = q("SELECT abook_xchan FROM abook WHERE abook_channel = %d AND abook_self = 0 AND abook_xchan != '' LIMIT 1", $uid)[0]['abook_xchan'] ?? '';
try {
    $menu("$n & sub", [['Team', '/page/x/team?a=1&b=2', ''], ['Loop', "menu:$n", ''], ['Deep', "menu:$n-deep", '']]);
    $menu("$n-deep", [['Jobs & co', '/page/x/jobs', ''], ['Deeper', "menu:$n-deeper", '']]);
    $menu("$n-deeper", [['Too deep', '/page/x/deep', '']]);
    $menu($n, [['About', "menu:$n & sub", ''], ['Home', '/page/x/home', ''], ['Secret', '/page/x/secret', $reader ?: 'nobody'],
        ['Again', "menu:$n & sub", ''], ['Gone', 'menu:no-such-menu', '']]);
    $menu("$n-private", [['Secret', '/page/x/secret', $reader ?: 'nobody']]);

    $tree = Menus::tree($uid, '', $n);
    check('a menu nests three levels, a submenu as often as it is linked, never in itself',
        $show($tree['items']) === 'About(Team Deep(Jobs & co)) Home Again(Team Deep(Jobs & co))');
    check('a link leaves as it was typed', str_ends_with($tree['items'][0]['items'][0]['url'], 'team?a=1&b=2'));
    check('no such menu', Menus::tree($uid, '', "$n-none") === null);

    $links = fn(string ...$names) => array_map(fn($i, $m) => ['id' => "l$i", 'name' => "Tab $i", 'url' => "menu:$m"], array_keys($names), $names);
    ChannelTabs::save($uid, ['l0', 'stream'], [], $links($n, "$n-private", "$n-none", "$n & sub"));
    $tabs = array_column(ChannelTabs::visible($uid, $nick, $perms), null, 'id');
    check('a menu is a tab with its items, in the owner\'s order', array_key_first($tabs) === 'l0'
        && $tabs['l0']['label'] === 'Tab 0' && $tabs['l0']['items'] === $tree['items']);
    check('each menu is a tab of its own', isset($tabs['l3']));
    check('an empty or a missing one is no tab', !isset($tabs['l1']) && !isset($tabs['l2']));
    if ($reader) check('its private items come with their reader',
        $show(array_column(ChannelTabs::visible($uid, $nick, $perms, $reader), null, 'id')['l1']['items'] ?? []) === 'Secret');
    else echo "skip  the channel has no contact to show a private item to\n";
    check('no menu for who may not see webpages', !array_intersect(['l0', 'l3'], array_column(ChannelTabs::visible($uid, $nick, ['view_pages' => 0] + $perms), 'id')));
    check('the owner still sees a missing one listed', in_array('l2', array_column(ChannelTabs::all($uid, $nick), 'id'), true));
    ChannelTabs::save($uid, ['stream'], []);
    check('saving without links keeps the menus', in_array('l0', array_column(ChannelTabs::all($uid, $nick), 'id'), true));
    del_pconfig($uid, 'spa', 'channel_tabs');

    ChannelTabs::save($uid, ['files', 'stream'], ['photos', 'stream', '<b>', ['x']]);
    $v = $ids(ChannelTabs::visible($uid, $nick, $perms));
    check('visitors get the owner\'s order without the hidden tab', str_starts_with($v, 'files stream ') && !str_contains($v, 'photos'));
    check('without the permission there is no tab', !str_contains($ids(ChannelTabs::visible($uid, $nick, ['view_storage' => 0] + $perms)), 'files'));
    check('the owner still sees it listed', in_array('photos', array_column(ChannelTabs::all($uid, $nick), 'id'), true));

    del_pconfig($uid, 'spa', 'channel_tabs');
    $v = $ids(ChannelTabs::visible($uid, $nick, $perms));
    ChannelTabs::detachFromNav($uid);
    $saved = json_decode(get_pconfig($uid, 'spa', 'channel_tabs'), true);
    check('detaching from the nav changes nothing for visitors', $ids(ChannelTabs::visible($uid, $nick, $perms)) === $v && is_array($saved));
    ChannelTabs::save($uid, [], ['wiki']);
    ChannelTabs::detachFromNav($uid);
    check('and never overwrites a saved list', json_decode(get_pconfig($uid, 'spa', 'channel_tabs'), true)['hidden'] === ['wiki']);
} finally {
    foreach ($made as $id) menu_delete_id($id, $uid);
    if ($before) set_pconfig($uid, 'spa', 'channel_tabs', $before[0]['v']);
    else del_pconfig($uid, 'spa', 'channel_tabs');
}

echo $fail ? "\n$fail failed\n" : "\nall ok\n";
exit($fail ? 1 : 0);
