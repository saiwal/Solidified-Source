<?php
if (PHP_SAPI !== 'cli') exit;   // deployed into the web root by the build; never runnable over HTTP
/**
 * Self-check for the feed parsing in Handlers/Rss. No Hubzilla, no network:
 *
 *   php spa-core/Api/Handlers/Rss.test.php
 */

require_once __DIR__ . '/../Concerns/ValidatesRemoteHost.php';
require_once __DIR__ . '/Rss.php';

$parse = new ReflectionMethod(\Utsukta\SpaCore\Api\Handlers\Rss::class, 'parse');
$titles = fn(string $xml) => array_column($parse->invoke(null, $xml)['items'] ?? [], 'title');
$fail = 0;
$check = function (string $l, $got, $want) use (&$fail) {
    if ($got === $want) { echo "ok    $l\n"; return; }
    $fail++; echo "FAIL  $l: " . json_encode($got, JSON_UNESCAPED_UNICODE) . "\n";
};

$rss = fn(string $item) => "<rss version='2.0'><channel><title>F</title><link>https://a.b</link><item>$item</item></channel></rss>";
$check('a title stays as it is', $titles($rss('<title> Hello </title><description>Text</description>')), ['Hello']);
$check('no title: the first words, lines apart, entities read', $titles($rss('<description>&lt;p&gt;Tea &amp;amp; cake&lt;/p&gt;&lt;p&gt;at ten&lt;br&gt;sharp&lt;/p&gt;</description>')), ['Tea & cake at ten sharp']);
$check('a long text is cut', mb_strlen($titles($rss('<description>' . str_repeat('word ', 90) . '</description>'))[0]), 160);
$check('Atom too', $titles("<feed xmlns='http://www.w3.org/2005/Atom'><title>F</title><entry><title></title><content type='html'>&lt;b&gt;Hi&lt;/b&gt; there</content></entry></feed>"), ['Hi there']);
$check('nothing at all is empty', $titles($rss('<link>https://a.b/1</link>')), ['']);

echo $fail ? "$fail check(s) FAILED\n" : "all checks passed\n";
exit($fail ? 1 : 0);
