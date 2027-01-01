<?php
if (PHP_SAPI !== 'cli') exit;   // deployed into the web root by the build; never runnable over HTTP
/**
 * NavLinks: which addresses a nav link may have. No database.
 *
 *   ddev exec php core/extend/theme/utsukta-themes/solidified/spa-core/Api/NavLinks.test.php
 */

for ($dir = __DIR__; $dir !== '/'; $dir = dirname($dir)) {
    if (file_exists("$dir/include/cli_startup.php")) { chdir($dir); break; }
}
require_once 'include/cli_startup.php';
cli_startup();
require_once __DIR__ . '/../../vendor/autoload.php';

use Utsukta\SpaCore\Api\NavLinks;

$fail = 0;
function check(string $what, bool $ok): void {
    global $fail;
    echo ($ok ? 'ok   ' : 'FAIL ') . $what . "\n";
    if (!$ok) $fail++;
}
$root = z_root();
foreach ([
    'https://example.org/a?b=c#d' => 'https://example.org/a?b=c#d',
    ' example.org/page '          => 'https://example.org/page',
    'example.org:8080/x'          => 'https://example.org:8080/x',
    "$root/wiki/me/Home?x=1"      => '/wiki/me/Home?x=1',
    $root                         => '/',
    "$root?x"                     => '/?x',
    "$root.evil.org/"             => "$root.evil.org/",
    '/network?search=news'        => '/network?search=news',
    "https://de.wikipedia.org/wiki/K\u{f6}ln" => "https://de.wikipedia.org/wiki/K\u{f6}ln",
    'javascript:alert(1)'         => '',
    'JavaScript:alert(1)'         => '',
    'data:text/html,x'            => '',
    '//evil.org'                  => '',
    '/\\evil.org'                 => '',
    'https:///x'                  => '',
    'https://a b'                 => '',
    'https://a"><script>'         => '',
    ''                            => '',
] as $in => $want)
    check("'$in' → '$want'", NavLinks::url($in) === $want);
check('only text is an address', NavLinks::url(['x']) === '' && NavLinks::url(null) === '');

$l = NavLinks::clean([['id' => 'l1', 'name' => ' <b>Docs</b> ', 'url' => '/help'], ['id' => 'l2', 'name' => '', 'url' => '/help'],
    ['id' => '../x', 'name' => 'x', 'url' => '/x'], ['id' => 'l3', 'name' => 'x', 'url' => 'ftp://x'], 'junk', ['id' => ['l4']]]);
check('a list keeps only what is complete', count($l) === 1 && $l[0]['id'] === 'l1' && !str_contains($l[0]['name'], '<'));
check('no list is an empty one', NavLinks::clean(null) === [] && NavLinks::clean('x') === []);
$m = [['id' => 'l1', 'name' => 'Pages', 'url' => 'menu: main menu '], ['id' => 'l2', 'name' => 'x', 'url' => 'menu:']];
check('a menu only where menus are allowed', NavLinks::clean($m) === []
    && array_column(NavLinks::clean($m, true), 'url') === ['menu:main menu']);
check('a path knows its link', NavLinks::knows('/nav-link/l1', ['l1']) && !NavLinks::knows('/nav-link/l2', ['l1']) && NavLinks::knows('/wiki/me', []));

echo $fail ? "\n$fail failed\n" : "\nall ok\n";
exit($fail ? 1 : 0);
