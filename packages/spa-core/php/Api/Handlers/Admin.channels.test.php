<?php
if (PHP_SAPI !== 'cli') exit;   // deployed into the web root by the build; never runnable over HTTP
/**
 * Self-check for Admin → Channels: search, filters, sort order, paging, dates,
 * and that you can't delete the channel you are using. Adds an account and 55
 * bare channel rows (zztestch…) and removes them again. Every request is made
 * as one of those rows, and only those rows are acted on: were the guard on
 * deleting to fail, it would delete a throwaway.
 *
 *   php spa-core/Api/Handlers/Admin.channels.test.php
 */
$dir = __DIR__;
while ($dir !== '/' && !is_file("$dir/include/cli_startup.php")) $dir = dirname($dir);
chdir($dir);
require_once 'include/cli_startup.php';
cli_startup();
require_once __DIR__ . '/../../../vendor/autoload.php';
require_once 'include/channel.php';

use Utsukta\SpaCore\Api\Auth;
use Utsukta\SpaCore\Api\Handlers\Admin;

// Child: one request as channel $argv[2] (Response::send exits).
if (in_array($argv[1] ?? '', ['get', 'post'], true)) {
    if (!session_id()) { session_id('zztest'); @session_start(); }   // local_channel() wants one
    $_SESSION['authenticated'] = 1;
    $_SESSION['uid'] = intval($argv[2]);
    $in = json_decode($argv[3], true);
    if ($argv[1] === 'get') $_GET = $in; else Auth::$parsedBody = $in;
    (new ReflectionMethod(Admin::class, $argv[1] . 'Channels'))->invoke((new ReflectionClass(Admin::class))->newInstanceWithoutConstructor());
    exit;
}

$me = 0;
$fail = 0;
$check = function (string $l, bool $ok) use (&$fail) { echo ($ok ? 'ok    ' : 'FAIL  ') . "$l\n"; if (!$ok) $fail++; };
$ask = function (string $verb, array $in) use (&$me) {
    $out = (string) shell_exec(implode(' ', array_map('escapeshellarg', [PHP_BINARY, __FILE__, $verb, (string) $me, json_encode($in)])) . ' 2>/dev/null');
    $json = json_decode($out, true);
    if ($json === null) echo "      not JSON: " . substr($out, 0, 300) . "\n";
    return $json;
};
$get = fn(array $in) => $ask('get', $in);
$addr = fn(?array $d) => array_column($d['data'] ?? [], 'channel_address');
$flags = fn(int $id) => intval(q("SELECT channel_pageflags FROM channel WHERE channel_id = %d", $id)[0]['channel_pageflags'] ?? -1);
$sweep = function () {
    q("DELETE FROM abook WHERE abook_xchan = 'zztestch'");
    q("DELETE FROM channel WHERE channel_address LIKE '%s'", dbesc('zztestch%'));
    q("DELETE FROM account WHERE account_email = 'zztestch@example.invalid'");
};

$sweep();
try {
    q("INSERT INTO account (account_email) VALUES ('zztestch@example.invalid')");
    $acct = intval(q("SELECT account_id FROM account WHERE account_email = 'zztestch@example.invalid'")[0]['account_id']);
    $blank = ['channel_guid_sig', 'channel_pubkey', 'channel_prvkey', 'channel_epubkey', 'channel_eprvkey', 'channel_allow_cid',
        'channel_allow_gid', 'channel_deny_cid', 'channel_deny_gid', 'channel_password', 'channel_salt'];
    for ($i = 1; $i <= 55; $i++)
        q("INSERT INTO channel (channel_account_id, channel_name, channel_address, channel_pageflags, channel_active, channel_lastpost, "
            . implode(', ', $blank) . ") VALUES (%d, '%s', '%s', %d, '%s', '%s'" . str_repeat(", ''", count($blank)) . ")",
            $i === 1 ? $acct : 0,
            dbesc(sprintf('Zz_Name %02d', 56 - $i)), dbesc(sprintf('zztestch%02d', $i)),
            intval($i === 3 ? PAGE_CENSORED : ($i === 4 ? PAGE_ALLOWCODE : 0)),
            dbesc(sprintf('2021-01-01 00:%02d:00', $i)),
            dbesc($i === 1 ? '0001-01-01 00:00:00' : sprintf('2021-01-01 00:%02d:00', 59 - $i)));
    $id = fn(int $n) => intval(q("SELECT channel_id FROM channel WHERE channel_address = '%s'", dbesc(sprintf('zztestch%02d', $n)))[0]['channel_id'] ?? 0);
    $me = $id(1);
    q("INSERT INTO abook (abook_account, abook_channel, abook_xchan, abook_created, abook_self) VALUES (%d, %d, 'zztestch', '2020-05-06 07:08:09', 1)", $acct, $me);

    $plain = $get([]);
    $check('no parameters: newest first', ($addr($plain)[0] ?? '') === 'zztestch55');
    $check('the system channel is not listed', !in_array('sys', $addr($get(['search' => 'sys', 'sort' => 'created', 'dir' => 'asc'])), true));

    $all = $get(['search' => '@ZZTESTCH']);
    $check('search ignores case and a leading @', $all['meta']['root_count'] === 55 && count($all['data']) === 50 && $all['meta']['has_more']);
    $check('counts follow the search', $all['meta']['counts'] == ['all' => 55, 'censored' => 1, 'code' => 1]);
    $last = $get(['search' => 'zztestch', 'page' => '9']);
    $check('page past the end is the last, with no more after it', $last['meta']['offset'] === 50 && count($last['data']) === 5 && $last['meta']['has_more'] === false);
    $check('found by name, _ taken literally', $addr($get(['search' => 'zz_name 55'])) === ['zztestch01'] && !$get(['search' => 'zz_estch'])['data']);
    $check('a quote is only a quote', $get(['search' => "zz'x\\"])['meta']['root_count'] === 0);

    foreach ([['created', 'asc', 1], ['created', 'desc', 55], ['name', 'asc', 55], ['name', 'desc', 1],
              ['active', 'desc', 55], ['active', 'asc', 1], ['post', 'desc', 2], ['post', 'asc', 1]] as [$sort, $d, $n])
        $check("sort $sort $d", ($addr($get(['search' => 'zztestch', 'sort' => $sort, 'dir' => $d]))[0] ?? '') === sprintf('zztestch%02d', $n));
    $check('unknown sort is the default', ($addr($get(['search' => 'zztestch', 'sort' => 'channel_prvkey']))[0] ?? '') === 'zztestch55');
    $check('filters', $addr($get(['search' => 'zztestch', 'filter' => 'censored'])) === ['zztestch03']
        && $addr($get(['search' => 'zztestch', 'filter' => 'code'])) === ['zztestch04']);

    $mine = $get(['search' => 'zztestch@example'])['data'] ?? [];
    $check('found by the account email, marked as the one in use', $addr(['data' => $mine]) === ['zztestch01']
        && $mine[0]['is_self'] && $mine[0]['account_email'] === 'zztestch@example.invalid');
    $check('created and last active are different dates', str_starts_with($mine[0]['channel_created'], '2020-05-06') && str_starts_with($mine[0]['channel_active'], '2021-01-01'));
    $check('no keys or flags in a row', !preg_grep('/key|salt|password|flags/', array_keys($mine[0])));

    $r = $ask('post', ['action' => 'delete', 'channel_id' => $me]);
    $check("can't delete the channel in use", ($r['error']['status'] ?? 0) === 409 && $flags($me) === 0);
    $ask('post', ['action' => 'allowcode', 'channel_id' => $id(5)]);
    $check('allow code', (bool) ($flags($id(5)) & PAGE_ALLOWCODE));
    $ask('post', ['action' => 'disallowcode', 'channel_id' => $id(5)]);
    $check('disallow code', $flags($id(5)) === 0);
} finally {
    $sweep();
}
$check('cleaned up', !q("SELECT channel_id FROM channel WHERE channel_address LIKE '%s'", dbesc('zztestch%')));
exit($fail ? 1 : 0);
