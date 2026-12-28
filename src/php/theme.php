<?php

/**
 *   * Name: Solidified
 *   * Description: SolidJS based theme
 *   * Version: 1.0 RC3
 *   * MinVersion: 11.0
 *   * MaxVersion: 15.0
 *   * Author: Saiwal sk@utsukta.org
 *   * Maintainer: Saiwal sk@utsukta.org
 *   * Compat: Hubzilla [*]
 *
 */

function solidified_init() {
	// One enabled theme owns /spa and the shared hooks; if its folder was
	// deleted, another takes over here. The class is usually loaded by now, from
	// the owner's copy, which may be an older one without claim().
	$spa = 'Utsukta\SpaCore\Api\SpaTheme';
	if (!class_exists($spa)) require_once __DIR__ . '/../vendor/autoload.php';
	if (method_exists($spa, 'claim') && !$spa::claim()) {
		// All of them are disabled, yet core still picks this theme for the hub's
		// default and for channels set to it. Without /spa it can't even show a
		// login form, so nobody could get in to enable one again.
		App::$layout['theme'] = 'redbasic';
		return;
	}

	// What was already waiting before this page ran: see theme_init.php.
	App::$data['spa_notices'] = solidified_notices();

	// Core answers /chanview?hash= with a redirect to the remote profile (any
	// zot channel or connection), so a reload or a new tab left the hub. The
	// SPA has its own page for it. Links by address, url or cid stay core's:
	// that page doesn't read those.
	\Zotlabs\Extend\Hook::insert('chanview_mod_content', function (&$arr) {
		if (!empty($_GET['hash'])) {
			$arr = ['content' => '', 'replace' => true];
		}
	});
}

/** The observer's undelivered notice()/info() messages (boot.php's storage). */
function solidified_notices() {
	return get_xconfig(solidified_notice_hash(), 'sse', 'notifications', []) ?: [];
}

function solidified_notice_hash() {
	return get_observer_hash() ?: 'sse_id.' . session_id();
}
