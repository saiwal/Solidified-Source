<?php
if (PHP_SAPI !== 'cli') exit;   // deployed into the web root by the build; never runnable over HTTP
/**
 * Editing your comment on someone else's thread from another clone than the one
 * it was written on: the row must stop carrying the encoded original (or that is
 * what goes out), and the change must be handed to the thread owner directly,
 * since Notifier only does so on the hub that minted the mid.
 *
 * Writes a thread and a comment into one channel's stream with deliver off,
 * edits the comment, then deletes both. The owner has no such thread, so the
 * packet it gets is refused as "comment parent not found".
 *
 *   ddev exec php core/extend/theme/utsukta-themes/solidified/spa-core/Api/Handlers/Item.clone.test.php
 */

for ($dir = __DIR__; $dir !== '/'; $dir = dirname($dir)) {
    if (file_exists("$dir/include/cli_startup.php")) { chdir($dir); break; }
}
require_once 'include/cli_startup.php';
cli_startup();
require_once dirname(__DIR__, 3) . '/vendor/autoload.php';

// ── Step mode: one edit as channel $uid ────────────────────────────────────
if (($argv[1] ?? '') === 'step') {
    [, , $uid, $uuid] = $argv;
    $ch = channelx_by_n(intval($uid));

    @session_start();
    $_SESSION['uid']              = intval($ch['channel_id']);
    $_SESSION['account_id']       = intval($ch['channel_account_id']);
    $_SESSION['authenticated']    = 1;
    $_SESSION['solidified_csrf']  = 'test-token';
    $_SERVER['HTTP_X_CSRF_TOKEN'] = 'test-token';
    $_SERVER['CONTENT_TYPE']      = 'multipart/form-data';
    $_POST                        = ['body' => 'edited by test', 'mimetype' => 'text/bbcode'];

    App::$channel  = $ch;
    App::$observer = q("SELECT * FROM xchan WHERE xchan_hash = '%s'", dbesc($ch['channel_hash']))[0];
    App::$argv     = ['spa', 'item', $uuid, 'edit'];
    App::$argc     = 4;

    (new \Utsukta\SpaCore\Api\Handlers\Item())->post();
    exit;
}

// ── Driver ─────────────────────────────────────────────────────────────────
$ch = q("SELECT * FROM channel WHERE channel_removed = 0 AND channel_system = 0 ORDER BY channel_id LIMIT 2");
if (count($ch ?: []) < 2) { echo "SKIP  need two channels\n"; exit(0); }
[$me, $owner] = $ch;

$fail = 0;
$check = function (bool $cond, string $label, string $detail = '') use (&$fail) {
    echo ($cond ? 'ok    ' : 'FAIL  ') . $label . "\n" . ($cond ? '' : $detail);
    if (!$cond) $fail++;
};

$ids = [];
$store = function (string $host, string $author, string $ownerHash, ?string $parent = null, string $obj = '', int $origin = 0) use ($me, &$ids): array {
    $uuid = new_uuid();
    $mid  = "$host/item/$uuid";
    $x = item_store([
        'aid' => $me['channel_account_id'], 'uid' => $me['channel_id'],
        'uuid' => $uuid, 'mid' => $mid, 'parent_mid' => $parent ?? $mid, 'thr_parent' => $parent ?? $mid,
        'author_xchan' => $author, 'owner_xchan' => $ownerHash,
        'item_wall' => 0, 'item_origin' => $origin, 'item_thread_top' => $parent ? 0 : 1,
        'verb' => 'Create', 'obj_type' => 'Note', 'obj' => $obj, 'body' => 'original',
    ], deliver: false, addAndSync: false);
    $ids[] = $id = intval($x['item_id']);
    return [$uuid, $id, $mid];
};
$relay = fn(string $cmd, int $id): bool => (new ReflectionMethod(
    \Utsukta\SpaCore\Api\Handlers\Item::class, 'relayFromClone'))->invoke(null, $cmd, $id);

$other = 'https://clone.invalid';
$stale = json_encode(['type' => 'Note', 'content' => 'original', 'source' => ['content' => 'original', 'mediaType' => 'text/bbcode']]);
try {
    [, , $top]     = $store($other, $owner['channel_hash'], $owner['channel_hash']);
    [$uuid, $id]   = $store($other, $me['channel_hash'], $owner['channel_hash'], $top, $stale);
    [, $localId]   = $store(z_root(), $me['channel_hash'], $owner['channel_hash'], $top, '', 1);
    [, $foreignId] = $store($other, $owner['channel_hash'], $owner['channel_hash'], $top);
    [, , $myTop]   = $store($other, $me['channel_hash'], $me['channel_hash']);
    [, $ownId]     = $store($other, $me['channel_hash'], $me['channel_hash'], $myTop);

    $r = json_decode((string) shell_exec(escapeshellarg(PHP_BINARY) . ' ' . escapeshellarg(__FILE__)
        . ' step ' . intval($me['channel_id']) . ' ' . escapeshellarg($uuid) . ' 2>&1'), true) ?: [];
    $check(!empty($r['data']['success']), 'a comment written on another clone can be edited', '      ' . json_encode($r) . "\n");

    $rows = q('SELECT * FROM item WHERE id = %d', $id);
    xchan_query($rows);
    $sent = \Zotlabs\Lib\Activity::encode_activity(fetch_post_tags($rows)[0]);
    $check(($sent['object']['source']['content'] ?? '') === 'edited by test', 'what goes out is the edited text',
        '      ' . json_encode($sent['object'] ?? null) . "\n");

    $check($relay('edit_post', $id), 'its edit is handed to the thread owner');
    $check(!$relay('edit_post', $localId), 'a comment written here is left to Notifier');
    $check(!$relay('edit_post', $foreignId), "someone else's comment is left to Notifier");
    $check(!$relay('edit_post', $ownId), 'a comment on your own thread is left to Notifier');
    $check(!$relay('wall-new', $id), 'only edits and deletes are handed over');
} finally {
    foreach ($ids as $i) {
        q("DELETE FROM term WHERE oid = %d AND otype = %d", $i, TERM_OBJ_POST);
        q("DELETE FROM iconfig WHERE iid = %d", $i);
        q("DELETE FROM item WHERE id = %d", $i);
    }
}
exit($fail ? 1 : 0);
