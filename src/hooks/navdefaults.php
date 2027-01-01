<?php

namespace {

	/**
	 * create_identity — a new channel starts with the nav the admin set up.
	 * Logic: spa-core Api/NavDefaults.php.
	 */
	function solidified_navdefaults_create_identity(&$uid) {
		require_once __DIR__ . '/../vendor/autoload.php';
		\Utsukta\SpaCore\Api\NavDefaults::onCreate(intval($uid));
	}
}
