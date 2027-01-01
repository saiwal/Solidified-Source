<?php
/**
 * Utsukta\SpaCore\Api\Concerns\FilesByRules
 *
 * Auto-files incoming posts into inbox folders, Thunderbird-style. A rule is
 * `{ id, name, folder, expr }` where `expr` is the message-filter DSL string
 * the client's filter-dsl.ts already compiles for the connection and channel
 * filter boxes — so there is exactly one compiler and it lives on the client.
 * Matching is core's own `Zotlabs\Lib\MessageFilter` with an empty exclude
 * list, which makes `evaluate()` a plain "did this expression match" predicate.
 *
 * Filing writes the same `TERM_FILE` term `Item.php::saveToFolder()` writes, so
 * an auto-filed post is indistinguishable from a hand-filed one and the folder
 * list, counts, badges and drag-and-drop need no changes.
 *
 * Runs when the inbox's unfiltered feed loads, over every thread that arrived
 * since the last run, oldest first. A cursor (`pconfig spa/rules_cursor`,
 * "<received> <item id>") holds the last one considered, so each post is
 * evaluated once and rules apply to new mail only. It follows `received`, not
 * `created`: a boosted or late-delivered post is written long before it arrives.
 */

namespace Utsukta\SpaCore\Api\Concerns;

use Zotlabs\Lib\MessageFilter;

// No file-scope requires: every caller (HqMessages, Settings) runs inside a
// booted Hubzilla, and keeping this file loadable on its own is what lets
// FilesByRules.test.php run without a database.

trait FilesByRules
{
    public const RULES_MAX       = 16;
    public const RULE_EXPR_MAX   = 512;
    public const RULE_NAME_MAX   = 64;
    public const RULES_BATCH     = 100;
    public const RULES_BUDGET    = 1.5;

    /** Decoded, validated rule list. Invalid entries are dropped, not fatal. */
    public static function inboxRules(int $uid): array
    {
        $raw = get_pconfig($uid, 'spa', 'inbox_rules', '');
        if (!$raw) {
            return [];
        }
        $decoded = json_decode($raw, true);
        return is_array($decoded) ? self::validateRules($decoded) : [];
    }

    /**
     * Shared by the reader above and the settings POST, so a rule that would be
     * skipped at read time can't be saved in the first place.
     */
    public static function validateRules(array $rules): array
    {
        $out = [];
        foreach ($rules as $r) {
            if (!is_array($r)) {
                continue;
            }
            $folder = trim((string) ($r['folder'] ?? ''));
            $expr   = trim((string) ($r['expr']   ?? ''));
            // A rule with no expression would match nothing; one with no folder
            // has nowhere to put it. Either way it is not a rule.
            if ($folder === '' || $expr === '') {
                continue;
            }
            if (mb_strlen($folder) > self::RULE_NAME_MAX || mb_strlen($expr) > self::RULE_EXPR_MAX) {
                continue;
            }
            $out[] = [
                'id'      => substr(notags((string) ($r['id'] ?? '')), 0, 32) ?: random_string(8),
                'name'    => substr(notags((string) ($r['name'] ?? '')), 0, self::RULE_NAME_MAX),
                'folder'  => notags($folder),
                'expr'    => $expr,
                'enabled' => !isset($r['enabled']) || (bool) $r['enabled'],
            ];
            if (count($out) >= self::RULES_MAX) {
                break;
            }
        }
        return $out;
    }

    /**
     * Runs the rules over everything that arrived since the cursor.
     *
     * $fetch(string $received, int $id, int $limit) returns the next threads
     * after that position, ordered by (received, id), already through
     * fetch_post_tags() and xchan_query() — the `#tag` / `@mention` /
     * `$category` and the sender forms read `term` and `author`.
     *
     * Stops after RULES_BUDGET seconds so a large mailbox can't hold up the
     * inbox; the cursor is saved per batch and the next load carries on.
     */
    protected function applyInboxRules(int $uid, callable $fetch): void
    {
        $rules = array_values(array_filter(self::inboxRules($uid), fn($r) => $r['enabled']));
        if (!$rules) {
            return;
        }

        $cursor = (string) get_pconfig($uid, 'spa', 'rules_cursor', '');
        // No cursor yet: start from now and file nothing. Silently refiling a
        // whole mailbox would be a nasty surprise.
        if ($cursor === '') {
            self::startRulesNow($uid);
            return;
        }
        // A cursor without an id is the reset value, or predates the id.
        $received = substr($cursor, 0, 19);
        $id       = intval(substr($cursor, 20));

        // Only a language rule reads the plain text, and rendering every post
        // to get it is by far the slowest part of a run.
        $needsText = (bool) array_filter($rules, fn($r) => str_contains($r['expr'], 'lang'));

        $stop = microtime(true) + self::RULES_BUDGET;
        do {
            $items = $fetch($received, $id, self::RULES_BATCH);
            foreach ($items as $item) {
                $this->fileByRules($uid, $item, $rules, $needsText);
            }
            if ($items) {
                $last     = end($items);
                $received = $last['received'];
                $id       = intval($last['id']);
                set_pconfig($uid, 'spa', 'rules_cursor', "$received $id");
            }
        } while (count($items) === self::RULES_BATCH && microtime(true) < $stop);
    }

    /** Rules apply from this moment on; whatever arrived before is left alone. */
    protected static function startRulesNow(int $uid): void
    {
        set_pconfig($uid, 'spa', 'rules_cursor', datetime_convert());
    }

    private function fileByRules(int $uid, array $item, array $rules, bool $needsText): void
    {
        // Same preparation post_is_importable() does — without it a lang=
        // rule detects the language of raw bbcode.
        $options = $needsText
            ? ['plaintext' => html2plain(prepare_text($item['body'] ?? '', $item['mimetype'] ?? 'text/bbcode'))]
            : [];

        // MessageFilter's ?field tester is flat-key only — $item['author']
        // is an array, so ?author.xchan_name would silently read ''. The
        // sender fields read these helper keys instead. Keys must match
        // filter-dsl.ts.
        $probe = $item + [
            'filter_author_name' => (string) ($item['author']['xchan_name'] ?? ''),
            'filter_author_addr' => (string) ($item['author']['xchan_addr'] ?? ''),
        ];

        $existing = [];
        foreach (($item['term'] ?? []) as $term) {
            if (intval($term['ttype']) === TERM_FILE) {
                $existing[] = $term['term'];
            }
        }

        foreach ($rules as $rule) {
            if (in_array($rule['folder'], $existing, true)) {
                continue;
            }
            if (!(new MessageFilter($probe, html_entity_decode($rule['expr']), '', $options))->evaluate()) {
                continue;
            }
            $this->fileItem($uid, $item, $rule['folder']);
            $existing[] = $rule['folder'];
        }
    }

    /** The filing half of Item.php::saveToFolder(), minus the HTTP envelope. */
    private function fileItem(int $uid, array $item, string $folder): void
    {
        store_item_tag($uid, intval($item['id']), TERM_OBJ_POST, TERM_FILE, $folder, '');
        // item_retained rides on the thread root, as the manual path does.
        q("UPDATE item SET item_retained = 1, changed = '%s' WHERE id = %d AND uid = %d",
            dbesc(datetime_convert()),
            intval($item['parent']) ?: intval($item['id']),
            intval($uid)
        );
    }
}
