<?php
namespace Utsukta\SpaCore\Api\Handlers;

use App;
use Utsukta\SpaCore\Api\Auth;
use Utsukta\SpaCore\Api\Live as LiveLayer;
use Utsukta\SpaCore\Api\Response;
use Zotlabs\Lib\Config;

/**
 * POST /spa/live/token      — a client asks to join topics; gets a signed token
 *                             for the ones it may join, or data: null when the
 *                             hub has no live layer (the client keeps polling).
 * POST /spa/live/heartbeat  — the sidecar checks in (signed, no session).
 *
 * Protocol: src/docs/dev/en/3-data/live-protocol.md.
 */
class Live
{
    private const MAX_TOPICS = 50;

    public function post(): void
    {
        match (App::$argv[2] ?? '') {
            'token'     => $this->token(),
            'heartbeat' => $this->heartbeat(),
            default     => Response::error(404, 'Unknown live endpoint'),
        };
    }

    private function token(): void
    {
        // Any logged-in observer: remote (OWA) visitors may join the rooms and
        // docs they could read through the PHP endpoints anyway.
        $observer = Auth::requireLoggedInJson();
        if (!LiveLayer::available())
            Response::send(null);

        $want = Auth::$parsedBody['topics'] ?? [];
        if (!is_array($want) || count($want) > self::MAX_TOPICS)
            Response::error(400, 'topics must be an array of at most ' . self::MAX_TOPICS);

        $granted = [];
        foreach ($want as $t)
            if (is_string($t) && self::allowed($t, $observer))
                $granted[] = $t;
        $granted = array_values(array_unique($granted));

        Response::send([
            'url'      => LiveLayer::publicUrl(),
            'v'        => LiveLayer::V,
            'token'    => LiveLayer::mint($observer, $granted),
            'topics'   => $granted,
            'features' => LiveLayer::features(),
        ]);
    }

    /** May this observer receive events for $topic? The same checks the PHP endpoints make. */
    public static function allowed(string $topic, string $observer): bool
    {
        [$kind, $id] = array_pad(explode(':', $topic, 2), 2, '');
        switch ($kind) {
            case 'user':
                // A local channel's own DMs and notifications. A visitor's live
                // on their home hub, so remote observers never get one.
                $channel = local_channel() ? App::get_channel() : null;
                return $channel && $id !== '' && $id === $channel['channel_hash'];

            case 'room':
                return ctype_digit($id) && self::roomAllowed(intval($id), $observer);

            default:
                return false;
        }
    }

    // As Chat.php: the owner grants the observer 'chat', and the room's own ACL lets them in.
    private static function roomAllowed(int $roomId, string $observer): bool
    {
        $r = q("SELECT cr_uid FROM chatroom WHERE cr_id = %d LIMIT 1", intval($roomId));
        if (!$r)
            return false;
        $uid = intval($r[0]['cr_uid']);
        if (!perm_is_allowed($uid, $observer, 'chat'))
            return false;

        require_once('include/security.php');
        $sql_extra = permissions_sql($uid);
        return (bool) q("SELECT cr_id FROM chatroom WHERE cr_id = %d AND cr_uid = %d $sql_extra LIMIT 1",
            intval($roomId), intval($uid));
    }

    private function heartbeat(): void
    {
        $raw = Auth::rawBody();
        if (!LiveLayer::verify($raw, (string) ($_SERVER['HTTP_X_LIVE_SIG'] ?? '')))
            Response::error(403, 'Bad signature');

        $body = json_decode($raw, true) ?: [];
        if (abs(time() - intval($body['ts'] ?? 0)) > 60)
            Response::error(403, 'Stale heartbeat');

        // Recorded even while the admin switch is off, so Admin → Live can say
        // "the sidecar is running" before it's turned on.
        Config::Set('spa', 'live_seen', time());
        Config::Set('spa', 'live_conns', max(0, intval($body['conns'] ?? 0)));
        Response::send(['ok' => true, 'enabled' => LiveLayer::enabled()]);
    }
}
