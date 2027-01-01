<?php
// packages/spa-core/php/Api/Concerns/SetsConversationTarget.php

namespace Utsukta\SpaCore\Api\Concerns;

/**
 * The conversation Collection every locally-originated item carries.
 *
 * Core sets it in one place (Zotlabs\Module\Item::post, the block it labels
 * "Set the conversation target") which runs *before* any item-type branching —
 * so posts, comments, cards, articles, webpages and blocks all get one. The SPA
 * builds each of those in a different handler, which is exactly how they all
 * came to be missing it; this trait is the one place they now share.
 */
trait SetsConversationTarget
{
    /**
     * Deliver a stored item AND the collection activity item_store() created
     * alongside it.
     *
     * Any item carrying a Collection target makes item_store() also write an
     * `Add` activity and return its id as `approval_id` (include/items.php
     * ~5364). That Add is not cosmetic: Libzot::process_delivery() *rejects* a
     * plain Create whose tgt_type is a Collection unless it arrives as a
     * relay or a collection operation ("not a collection activity"), so the Add
     * is what actually carries the post to its recipients. Core summons a
     * second Notifier for it at every store site (Zotlabs\Module\Item:1182,
     * Like, Share, Vote); summoning only the main item delivers to remote AP
     * inboxes but to no zot recipient at all.
     */
    private static function summonWithApproval(string $cmd, array $post): void
    {
        if (!empty($post['item_id']) && !self::relayFromClone($cmd, intval($post['item_id']))) {
            \Zotlabs\Daemon\Master::Summon(['Notifier', $cmd, $post['item_id']]);
        }
        if (!empty($post['approval_id'])) {
            \Zotlabs\Daemon\Master::Summon(['Notifier', $cmd, $post['approval_id']]);
        }
    }

    /**
     * Edit or delete your comment (or undo a reaction) on someone else's
     * thread from a different clone than the one it was written on.
     *
     * Only the thread owner can pass such a change on, and Notifier sends it to
     * them (as a `response`) only from the hub that minted the mid —
     * comment_local_origin(). From any other clone it broadcasts a bare
     * activity, which every zot hub drops as "not a collection activity", so
     * the change stayed on the clone it was made on. This is that `response`,
     * built the way Notifier builds it. False = not such an item, or the owner
     * isn't on zot: Notifier handles it as before.
     */
    private static function relayFromClone(string $cmd, int $iid): bool
    {
        if (!in_array($cmd, ['edit_post', 'drop'], true)) return false;

        $items   = q('SELECT * FROM item WHERE id = %d', $iid);
        $item    = $items[0] ?? null;
        $channel = $item ? channelx_by_n($item['uid']) : null;
        if (!$channel
            || $item['mid'] === $item['parent_mid']
            || $item['author_xchan'] !== $channel['channel_hash']
            || $item['owner_xchan'] === $channel['channel_hash']
            || intval($item['item_type']) !== ITEM_TYPE_POST
            || !item_forwardable($item)
            || (intval($item['item_origin']) && comment_local_origin($item))) {
            return false;
        }

        $hubs = q("SELECT hubloc.*, site.site_crypto FROM hubloc
                   LEFT JOIN site ON site.site_url = hubloc.hubloc_url
                   WHERE hubloc_hash = '%s' AND hubloc_network = 'zot6'
                   AND hubloc_error = 0 AND hubloc_deleted = 0
                   AND (site.site_dead = 0 OR site.site_dead IS NULL)",
            dbesc($item['owner_xchan']));
        if (!$hubs) return false;

        xchan_query($items);
        $items    = fetch_post_tags($items);
        $activity = \Zotlabs\Lib\Activity::encode_activity($items[0]);
        if (!$activity) return false;
        $data = \Zotlabs\Lib\Activity::build_packet($activity, $channel, false);

        $queued = [];
        foreach (array_column($hubs, null, 'hubloc_sitekey') as $hub) {
            $queued[] = $hash = new_uuid();
            \Zotlabs\Lib\Queue::insert([
                'hash'       => $hash,
                'account_id' => $channel['channel_account_id'],
                'channel_id' => $channel['channel_id'],
                'posturl'    => $hub['hubloc_callback'],
                'notify'     => \Zotlabs\Lib\Libzot::build_packet($channel, 'response', [$item['owner_xchan']],
                    $data, 'activitystreams', $hub['hubloc_sitekey'], $hub['site_crypto']),
            ]);
        }
        do_delivery($queued);

        // The clone it was written on ignores the owner's relay of an edit
        // (item_origin = 1 there), so it needs the row itself. A sync overwrites
        // that flag, and losing it would stop that hub from relaying its own
        // later edits — hence 1, not our 0. Deletes: deleteItem() syncs those.
        // ponytail: a third clone gets the 1 too and then only sees later edits
        // that reach it by sync, not ones made on the original hub; needs a
        // per-hub sync packet, which core has no call for.
        if ($cmd === 'edit_post') {
            $sync = ['item_origin' => 1] + $items[0];
            \Zotlabs\Lib\Libsync::build_sync_packet($item['uid'], ['item' => [encode_item($sync, true)]]);
        }
        return true;
    }

    // Conversation collection, mirroring core Zotlabs\Module\Item::post (the
    // block core labels "Set the conversation target"). Remote hubs thread
    // replies on this: both Activity::store() and Libzot::process_delivery()
    // *drop* a relayed comment whose parent carries a Collection target unless
    // the receiving channel owns the conversation, so follower copies wait for
    // the owner's canonical relay. An item stored without one has its replies
    // accepted out of band instead, and every hub ends up with a different
    // partial version of the thread.
    //
    // $parent is the item that was replied to, null for a new thread. Its
    // parent_mid — not its mid — is the thread root, which matters because the
    // SPA lets you reply to a comment and core only ever passes the root here.
    private static function conversationTarget(int $uid, string $ownerHash, string $mid, ?array $parent = null): array
    {
        $c = q('SELECT channel_address, channel_hash FROM channel WHERE channel_id = %d LIMIT 1',
            intval($uid)
        );

        if ($c && $c[0]['channel_hash'] === $ownerHash) {
            return [
                'target' => [
                    'id'           => str_replace('/item/', '/conversation/', $parent ? $parent['parent_mid'] : $mid),
                    'type'         => 'Collection',
                    'attributedTo' => z_root() . '/channel/' . $c[0]['channel_address'],
                ],
                'tgt_type' => 'Collection',
            ];
        }

        // Someone else's conversation: carry their collection through unchanged.
        // item_store() passes a string target straight to the column, so the
        // JSON we read back out of the parent row needs no re-encoding.
        if ($parent && !empty($parent['target'])) {
            return ['target' => $parent['target'], 'tgt_type' => $parent['tgt_type']];
        }

        return ['target' => '', 'tgt_type' => ''];
    }

}
