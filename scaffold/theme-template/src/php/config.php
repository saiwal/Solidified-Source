<?php

namespace {

	// /spa + shared hooks go to one enabled spa-core theme at a time (see SpaTheme).
	function __THEME_SLUG___theme_admin_enable() {
		require_once __DIR__ . '/../vendor/autoload.php';
		Utsukta\SpaCore\Api\SpaTheme::enable('__THEME_SLUG__');
  }

  function __THEME_SLUG___theme_admin_disable() {
		require_once __DIR__ . '/../vendor/autoload.php';
		Utsukta\SpaCore\Api\SpaTheme::disable('__THEME_SLUG__');
  }

  function theme_admin(&$a) {
  }

  function theme_admin_post() {
	}
}
