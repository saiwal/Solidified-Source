<?php
if (PHP_SAPI !== 'cli') exit;   // deployed into the web root by the build; never runnable over HTTP
/**
 * Self-check for the live layer's PHP side (Api/Live.php, Handlers/Live.php):
 * token format, topic permissions for local and remote observers, and that a
 * hub without the sidecar pays nothing in publish(). Restores every config
 * value it touches.
 *
 *   ddev exec php core/extend/theme/utsukta-themes/solidified/spa-core/Api/Handlers/Live.test.php
 */

for ($dir = __DIR__; $dir !== '/'; $dir = dirname($dir)) {
    if (file_exists("$dir/include/cli_startup.php")) { chdir($dir); break; }
}
require_once 'include/cli_startup.php';
cli_startup();

$autoload = dirname(__DIR__, 3) . '/vendor/autoload.php';
if (!file_exists($autoload)) {
    fwrite(STDERR, "run this from the deployed theme (expected $autoload)\n");
    exit(2);
}
require_once $autoload;

// Named before any output: once a line is printed, session_id() can no longer
// be set, and local_channel() needs it (see the owner checks below).
session_id('live-test');

use Utsukta\SpaCore\Api\Live;
use Utsukta\SpaCore\Api\Handlers\Live as LiveHandler;
use Zotlabs\Lib\Config;

$fail = 0;
function check(string $label, $got, $want): void
{
    global $fail;
    if ($got === $want) { echo "ok    $label\n"; return; }
    $fail++;
    echo "FAIL  $label\n      got  " . json_encode($got) . "\n      want " . json_encode($want) . "\n";
}

// ── Token format (mirrored by packages/spa-live readToken) ──────────────────
$t = Live::token(['v' => 1, 'sub' => 'abc', 'topics' => ['room:1'], 'exp' => 5], 'k');
[$p, $sig] = explode('.', $t);
check('token payload is base64url json', json_decode(base64_decode(strtr($p, '-_', '+/')), true)['topics'] ?? null, ['room:1']);
check('token signature verifies', Live::verify($p, $sig, 'k'), true);
check('wrong secret fails', Live::verify($p, $sig, 'other'), false);
check('empty signature fails', Live::verify($p, '', 'k'), false);

// ── Config-driven state, restored afterwards ────────────────────────────────
$keys = ['live_enabled', 'live_seen', 'live_internal'];
$saved = [];
foreach ($keys as $k) $saved[$k] = Config::Get('spa', $k, null);

try {
    Config::Set('spa', 'live_enabled', 0);
    Config::Set('spa', 'live_seen', time());
    check('off: no capability', Live::capability(), null);

    // A hub without the sidecar must not pay a network attempt per message.
    Config::Set('spa', 'live_internal', 'http://10.255.255.1:7789'); // unroutable
    $t0 = microtime(true);
    Live::publish('room:1', 'chat');
    check('off: publish returns at once', (microtime(true) - $t0) < 0.02, true);

    Config::Set('spa', 'live_enabled', 1);
    Config::Set('spa', 'live_seen', time() - 600);
    check('on but sidecar silent: no capability', Live::capability(), null);

    Config::Set('spa', 'live_seen', time());
    $cap = Live::capability();
    check('on and fresh: capability v', $cap['v'] ?? null, 1);
    check('on and fresh: url ends in /live', str_ends_with((string) ($cap['url'] ?? ''), '/live'), true);

    // Live but unreachable: bounded by the connect timeout, never a hang.
    $t0 = microtime(true);
    Live::publish('room:1', 'chat');
    check('unreachable sidecar: publish bounded', (microtime(true) - $t0) < 0.6, true);
} finally {
    foreach ($saved as $k => $v)
        $v === null ? Config::Delete('spa', $k) : Config::Set('spa', $k, $v);
}

// ── Topic permissions ──────────────────────────────────────────────────────
$room = q("SELECT cr_id, cr_uid FROM chatroom ORDER BY cr_id LIMIT 1");
if (!$room) {
    echo "SKIP  topic permissions: no chatroom on this hub\n";
} else {
    $uid = intval($room[0]['cr_uid']);
    $ch  = channelx_by_n($uid);

    // As the room's owner, a local channel.
    $_SESSION['authenticated'] = 1;
    $_SESSION['uid'] = $uid;
    App::set_channel($ch);
    App::set_observer(q("SELECT * FROM xchan WHERE xchan_hash = '%s' LIMIT 1", dbesc($ch['channel_hash']))[0]);

    check('owner: own user topic', LiveHandler::allowed('user:' . $ch['channel_hash'], $ch['channel_hash']), true);
    check('owner: another user topic', LiveHandler::allowed('user:someone-else', $ch['channel_hash']), false);
    check('owner: own room', LiveHandler::allowed('room:' . $room[0]['cr_id'], $ch['channel_hash']), true);
    check('missing room', LiveHandler::allowed('room:999999999', $ch['channel_hash']), false);
    check('non-numeric room', LiveHandler::allowed('room:1 OR 1=1', $ch['channel_hash']), false);
    check('unknown topic kind', LiveHandler::allowed('doc:wiki:1', $ch['channel_hash']), false);

    // A remote visitor: no local channel, so never a user: topic.
    $_SESSION['uid'] = 0;
    App::$channel = null;
    check('remote: no user topic', LiveHandler::allowed('user:' . $ch['channel_hash'], 'remote-xchan'), false);

    // A room behind a group ACL is closed to an observer outside it.
    $closed = q("SELECT cr_id, cr_uid FROM chatroom WHERE allow_gid != '' OR allow_cid != '' LIMIT 1");
    if ($closed) {
        App::set_observer(['xchan_hash' => 'not-a-member']);
        check('outsider: ACL room refused', LiveHandler::allowed('room:' . $closed[0]['cr_id'], 'not-a-member'), false);
    } else {
        echo "SKIP  ACL room: none on this hub\n";
    }
}

exit($fail ? 1 : 0);
