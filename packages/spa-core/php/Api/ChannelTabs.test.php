<?php
if (PHP_SAPI !== 'cli') exit;   // deployed into the web root by the build; never runnable over HTTP
/**
 * ChannelTabs: order, hiding, permissions — and that changing your own nav no
 * longer changes what visitors see. Uses the first local channel's real apps;
 * its saved list is put back at the end.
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
try {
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
    if ($before) set_pconfig($uid, 'spa', 'channel_tabs', $before[0]['v']);
    else del_pconfig($uid, 'spa', 'channel_tabs');
}

echo $fail ? "\n$fail failed\n" : "\nall ok\n";
exit($fail ? 1 : 0);
