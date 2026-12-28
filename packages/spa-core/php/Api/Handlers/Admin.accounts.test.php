<?php
if (PHP_SAPI !== 'cli') exit;   // deployed into the web root by the build; never runnable over HTTP
/**
 * Self-check for Admin → Accounts: search, filters, sort order, paging, and
 * what an admin may not do to their own account. Adds 60 throwaway accounts
 * (zztest-…@example.invalid) and one channel row, and removes them again.
 *
 *   php spa-core/Api/Handlers/Admin.accounts.test.php
 */
$dir = __DIR__;
while ($dir !== '/' && !is_file("$dir/include/cli_startup.php")) $dir = dirname($dir);
chdir($dir);
require_once 'include/cli_startup.php';
cli_startup();
require_once __DIR__ . '/../../../vendor/autoload.php';
require_once 'include/account.php';
require_once 'include/channel.php';

use Utsukta\SpaCore\Api\Auth;
use Utsukta\SpaCore\Api\Handlers\Admin;

// Child: one request as account $argv[2] (Response::send exits).
if (in_array($argv[1] ?? '', ['get', 'post'], true)) {
    $_SESSION['account_id'] = intval($argv[2]);
    $in = json_decode($argv[3], true);
    if ($argv[1] === 'get') $_GET = $in; else Auth::$parsedBody = $in;
    (new ReflectionMethod(Admin::class, $argv[1] . 'Accounts'))->invoke((new ReflectionClass(Admin::class))->newInstanceWithoutConstructor());
    exit;
}

$admin = q("SELECT account_id FROM account WHERE (account_roles & %d) > 0 ORDER BY account_id LIMIT 1", intval(ACCOUNT_ROLE_ADMIN));
if (!$admin) { echo "no admin account on this hub\n"; exit(2); }
$me = intval($admin[0]['account_id']);

$fail = 0;
$check = function (string $l, bool $ok) use (&$fail) { echo ($ok ? 'ok    ' : 'FAIL  ') . "$l\n"; if (!$ok) $fail++; };
$ask = function (string $verb, array $in) use ($me) {
    $out = (string) shell_exec(implode(' ', array_map('escapeshellarg', [PHP_BINARY, __FILE__, $verb, (string) $me, json_encode($in)])) . ' 2>&1');
    $json = json_decode($out, true);
    if ($json === null) echo "      not JSON: " . substr($out, 0, 300) . "\n";
    return $json;
};
$get = fn(array $in) => $ask('get', $in)['data'] ?? [];
$row = fn(int $id) => q("SELECT * FROM account WHERE account_id = %d", $id)[0] ?? null;
$sweep = function () {
    q("DELETE FROM channel WHERE channel_address = 'zztest_chan'");
    q("DELETE FROM account WHERE account_email LIKE '%s'", dbesc('zztest-%@example.invalid'));
    q("DELETE FROM register WHERE reg_hash = 'zztest'");
};
$mails = fn(array $d) => array_column($d['data'] ?? [], 'account_email');

$sweep();
try {
    for ($i = 1; $i <= 60; $i++) {
        q("INSERT INTO account (account_email, account_created, account_lastlog, account_expires, account_flags, account_service_class)
            VALUES ('%s', '%s', '%s', '%s', %d, '%s')",
            dbesc(sprintf('zztest-%02d@example.invalid', $i)),
            dbesc(sprintf('2020-01-01 00:%02d:00', $i - 1)),
            dbesc($i === 60 ? '0001-01-01 00:00:00' : sprintf('2021-01-01 00:%02d:00', 60 - $i)),
            dbesc($i <= 2 ? "2099-01-0$i 00:00:00" : '0001-01-01 00:00:00'),
            intval($i === 3 ? ACCOUNT_BLOCKED : ($i === 4 ? ACCOUNT_EXPIRED : 0)),
            dbesc(''));
    }
    $id = fn(int $n) => intval(q("SELECT account_id FROM account WHERE account_email = '%s'", dbesc(sprintf('zztest-%02d@example.invalid', $n)))[0]['account_id'] ?? 0);
    $blank = ['channel_guid_sig', 'channel_pubkey', 'channel_prvkey', 'channel_epubkey', 'channel_eprvkey', 'channel_allow_cid',
        'channel_allow_gid', 'channel_deny_cid', 'channel_deny_gid', 'channel_password', 'channel_salt'];
    q("INSERT INTO channel (channel_account_id, channel_name, channel_address, " . implode(', ', $blank) . ")
        VALUES (%d, 'Zz_Test Chan', 'zztest_chan'" . str_repeat(", ''", count($blank)) . ")", $id(5));

    $plain = $get([]);
    $check('no parameters: newest account first', ($plain['data'][0]['account_id'] ?? 0) == $id(60));
    $check('counts cover the hub', ($plain['meta']['counts']['all'] ?? 0) === $plain['meta']['root_count'] && $plain['meta']['root_count'] >= 61);

    $all = $get(['search' => 'ZZTEST-']);
    $check('search ignores case, 60 match', $all['meta']['root_count'] === 60 && count($all['data']) === 50 && $all['meta']['has_more']);
    $check('counts follow the search', $all['meta']['counts'] == ['all' => 60, 'blocked' => 1, 'expires' => 2, 'admin' => 0, 'pending' => 0]);
    $check('page past the end shows the last page', $get(['search' => 'zztest-', 'page' => '9'])['meta']['offset'] === 50);
    $check('% and _ are plain characters', $get(['search' => 'zztest%'])['meta']['root_count'] === 0 && $get(['search' => 'zztest-0_'])['meta']['root_count'] === 0);
    $check('a quote is only a quote', $get(['search' => "zz'x\\"])['meta']['root_count'] === 0);

    foreach (['z_test chan', 'zztest_chan'] as $s) {
        $byChan = $get(['search' => $s]);
        $check("found by channel ($s)", $mails($byChan) === ['zztest-05@example.invalid']);
    }
    $check('channels: names to link, addresses as before',
        ($byChan['data'][0]['channel_list'] ?? null) === [['name' => 'Zz_Test Chan', 'address' => 'zztest_chan']]
        && $byChan['data'][0]['channels'] === 'zztest_chan');

    $first = fn(string $sort, string $dir) => $mails($get(['search' => 'zztest-', 'sort' => $sort, 'dir' => $dir]))[0] ?? '';
    foreach ([['created', 'asc', 1], ['created', 'desc', 60], ['login', 'desc', 1], ['login', 'asc', 60],
              ['email', 'asc', 1], ['email', 'desc', 60], ['expires', 'asc', 1], ['expires', 'desc', 2]] as [$sort, $d, $n])
        $check("sort $sort $d", $first($sort, $d) === sprintf('zztest-%02d@example.invalid', $n));
    $check('unknown sort is the default', $first('account_password', 'desc') === 'zztest-60@example.invalid');

    $check('filter blocked', $mails($get(['search' => 'zztest-', 'filter' => 'blocked'])) === ['zztest-03@example.invalid']);
    $self = array_values(array_filter($get(['filter' => 'admin'])['data'], fn($a) => $a['is_self']));
    $check('filter admin has me, marked', count($self) === 1 && $self[0]['account_id'] == $me && $self[0]['is_admin']);
    $check('no roles, flags or password in a row', !array_intersect(['account_roles', 'account_flags', 'account_password', 'account_salt'], array_keys($self[0])));

    q("INSERT INTO register (reg_did2, reg_hash, reg_expires, reg_stuff) VALUES ('dzztest1', 'zztest', '2099-01-01 00:00:00', '{}')");
    $check('a sign-up without email shows its login name', array_column($get(['search' => 'dzztest'])['pending'], 'reg_email') === ['dzztest1']);

    foreach (['block', 'delete'] as $a) {
        $r = $ask('post', ['action' => $a, 'account_id' => $me]);
        $check("can't $a myself", ($r['error']['status'] ?? 0) === 409 && $row($me) && !($row($me)['account_flags'] & ACCOUNT_BLOCKED));
    }
    $ask('post', ['action' => 'block', 'account_id' => $id(6)]);
    $check('block', (bool) ($row($id(6))['account_flags'] & ACCOUNT_BLOCKED));
    $ask('post', ['action' => 'unblock', 'account_id' => $id(6)]);
    $check('unblock', !($row($id(6))['account_flags'] & ACCOUNT_BLOCKED));
    $gone = $id(7);
    $check('delete answers ok and deletes', ($ask('post', ['action' => 'delete', 'account_id' => $gone])['data']['status'] ?? '') === 'ok' && !$row($gone));

    $ask('post', ['action' => 'set_expires', 'account_id' => $id(4), 'expires' => '2020-01-01']);
    $check('a past date leaves an expired account expired', (bool) ($row($id(4))['account_flags'] & ACCOUNT_EXPIRED));
    $ask('post', ['action' => 'set_expires', 'account_id' => $id(4), 'expires' => '2099-01-01']);
    $check('a later date lets it log in again', !($row($id(4))['account_flags'] & ACCOUNT_EXPIRED));
} finally {
    $sweep();
}
$check('cleaned up', !q("SELECT account_id FROM account WHERE account_email LIKE '%s'", dbesc('zztest-%')));
exit($fail ? 1 : 0);
