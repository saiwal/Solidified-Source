<?php
if (PHP_SAPI !== 'cli') exit;   // deployed into the web root by the build; never runnable over HTTP
/**
 * Nav: the saved drag order and groups. No database.
 *
 *   ddev exec php core/extend/theme/utsukta-themes/solidified/spa-core/Api/Handlers/Nav.test.php
 */

for ($dir = __DIR__; $dir !== '/'; $dir = dirname($dir)) {
    if (file_exists("$dir/include/cli_startup.php")) { chdir($dir); break; }
}
require_once 'include/cli_startup.php';
cli_startup();
require_once __DIR__ . '/../../../vendor/autoload.php';

use Utsukta\SpaCore\Api\Handlers\Nav;

$fail = 0;
function check(string $what, bool $ok): void {
    global $fail;
    echo ($ok ? 'ok   ' : 'FAIL ') . $what . "\n";
    if (!$ok) $fail++;
}

$root = z_root();
$apps = [
    ['name' => 'Channel', 'url' => "$root/channel/me, $root/settings/channel_home"],
    ['name' => 'HQ',      'url' => "$root/hq"],
    ['name' => 'Network', 'url' => '$baseurl/network, $baseurl/settings/network'],
];
$names = fn($order) => implode(' ', array_column(Nav::sortByNavOrder($apps, $order), 'name'));
// The order the SPA saves is nav *paths*, never app names.
check('sorts apps by saved paths', $names(['/network', '/hq', '/channel/me']) === 'Network HQ Channel');
check('unknown apps follow, as they came', $names(['/network']) === 'Network Channel HQ');
check('no order keeps the list', $names([]) === 'Channel HQ Network');
check('junk in the order is skipped', $names([['x'], null, '/hq']) === 'HQ Channel Network');
check('sorts bare paths too', Nav::sortByNavOrder(['/inbox', '/directory/hubs'], ['/directory/hubs']) === ['/directory/hubs', '/inbox']);

$g = Nav::cleanGroups([
    'groups' => [['id' => 'gread', 'name' => ' Reading '], ['id' => 'social', 'name' => ''], ['id' => 'gnone', 'name' => ''],
        ['id' => '../x', 'name' => 'x'], 'junk', ['id' => ['a'], 'name' => 'x']],
    'apps' => ['/articles/me' => 'gread', '/hq' => 'system', '/wiki/me' => 'gnone', 'no-path' => 'social', '/x y' => 'social', '/z' => ['a']],
]);
check('groups keep their order and lose what is malformed', $g['groups'] === [['id' => 'gread', 'name' => 'Reading'], ['id' => 'social', 'name' => '']]);
check('apps only in groups that exist', (array) $g['apps'] === ['/articles/me' => 'gread', '/hq' => 'system']);
check('nothing saved is null', Nav::cleanGroups(null) === null && Nav::cleanGroups(['groups' => [], 'apps' => []]) === null);
check('apps is always an object', json_encode(Nav::cleanGroups(['groups' => [['id' => 'social', 'name' => 'People']]])['apps']) === '{}');

echo $fail ? "\n$fail failed\n" : "\nall ok\n";
exit($fail ? 1 : 0);
