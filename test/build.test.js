import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeEntities, parsePage, pageTitle } from '../src/page.js';
import { buildSections, markdown } from '../src/build.js';
import { run } from '../src/run.js';
import { fixture } from './fixture.js';

function expectedMarkdown(base) {
  return `# Example

> A "useful" & simple site.

## Main pages

- [Home](${base}/): A "useful" & simple site.
- [About](${base}/about): Meet us & our team.
- [/untitled](${base}/untitled)

## Blog

- [Blog](${base}/blog)
- [A \\[guide\\] & tips](${base}/blog/post): It's easy \u2013 really \u2014 that\u2019s all.

## Case studies

- [Project](${base}/case-studies/project/detail): A nested case study.

## Optional

- [Old page](${base}/archive/old): An older page.
`;
}

test('fixture builds exact Markdown, with metadata, ordered sections, omissions and skip reasons', async (t) => {
  const { base } = await fixture(t);
  const progress = [];
  const result = await run(base, { optional: [/^\/archive/], progress: (message) => progress.push(message) });
  assert.equal(markdown(result), expectedMarkdown(base));
  assert.deepEqual(result.skipped, [
    { url: base + '/meta-noindex', reason: 'noindex' },
    { url: base + '/header-noindex', reason: 'noindex' },
    { url: base + '/download', reason: 'Non-HTML content type' },
    { url: base + '/missing', reason: 'HTTP 404' },
    { url: base + '/alias', reason: `Canonical URL is listed: ${base}/about` },
    { url: base + '/external-canonical', reason: 'Canonical URL is not listed: https://example.com/unlisted' },
    { url: base + '/blog/post?view=full&sort=asc', reason: `Canonical URL is listed: ${base}/blog/post` },
  ]);
  assert.equal(result.truncated, false);
  assert.equal(progress.at(-1), 'Listed 7 pages; skipped 7');
});

test('metadata recognises attribute order, case, quoted delimiters, entities and whitespace', () => {
  const result = parsePage(`<head>
    <!-- <meta name="robots" content="noindex"> -->
    <script>const fake = '<meta name="robots" content="noindex">';</script>
    <TITLE> Plain &amp; title </TITLE>
    <META CONTENT=' OG &quot;title&quot; > &#x1f600; ' PROPERTY='og:title'>
    <meta property="og:site_name" content=" Example ">
    <meta property="og:description" content="Fallback">
    <meta NAME="description" CONTENT=" A&nbsp;description\n with &#39;quotes&#39;. ">
    <link href='/about?a=1&amp;b=2' rel='alternate CANONICAL'>
    </head><body><meta name="robots" content="noindex"></body>`);
  assert.deepEqual(result, { title: 'OG "title" > \ud83d\ude00', siteTitle: 'Example',
    description: 'A description with \'quotes\'.', canonical: '/about?a=1&b=2', noindex: false });
  assert.equal(parsePage('<title>Plain &amp; title</title>').title, 'Plain & title');
  assert.equal(parsePage('<title>Plain</title>').siteTitle, 'Plain');
  assert.equal(parsePage('<meta name=robots content=noindex>').noindex, true);
  assert.equal(decodeEntities('&amp; &quot; &#39; &nbsp; &ndash; &mdash; &rsquo; &#65; &#x42; &unknown;'),
    '& " \'   \u2013 \u2014 \u2019 A B &unknown;');
  assert.equal(decodeEntities('&#x110000; &#xD800; &#0;'), '\ufffd \ufffd \ufffd');
});

test('suffix removal matches the whole site name and keeps other suffixes', () => {
  for (const separator of ['|', '-', '\u2013', '\u2014']) {
    assert.equal(pageTitle(`A | guide ${separator} Example (UK)`, 'Example (UK)', 'https://example.com/a'), 'A | guide');
  }
  assert.equal(pageTitle('Guide | Other', 'Example', 'https://example.com/a'), 'Guide | Other');
  assert.equal(pageTitle('Guide | EXAMPLE', 'Example', 'https://example.com/a'), 'Guide');
  assert.equal(pageTitle('', 'Example', 'https://example.com/a?x=1'), '/a');
});

test('sections use sitemap group order even when the first page in a group was skipped', () => {
  const urls = ['/blog/missing', '/case-studies/first', '/blog', '/about', '/', '/archive/old']
    .map((path) => 'https://example.com' + path);
  const pages = urls.slice(1).map((url) => ({ url, title: 'Page', description: '' }));
  const sections = buildSections(pages, [/^\/archive/], urls);
  assert.deepEqual(sections.map((section) => section.name), ['Main pages', 'Blog', 'Case studies', 'Optional']);
  assert.deepEqual(sections[0].pages.map((page) => new URL(page.url).pathname), ['/about', '/']);
  assert.deepEqual(buildSections([], []), []);
});

test('missing descriptions omit blockquote and colon, and link text is escaped', () => {
  assert.equal(markdown({ title: 'Example', description: '', sections: [{ name: 'Main pages',
    pages: [{ url: 'https://example.com/a(b)', title: 'A [link]', description: '' }] }] }),
  '# Example\n\n## Main pages\n\n- [A \\[link\\]](https://example.com/a%28b%29)\n');
});

test('home metadata is used when home is outside the filtered list and explicit overrides win', async (t) => {
  const { base, hits } = await fixture(t);
  const result = await run(base, { sitemap: base + '/override.xml' });
  assert.equal(result.title, 'Example');
  assert.equal(result.description, 'A "useful" & simple site.');
  assert.ok(hits.some((hit) => hit.path === '/'));
  const override = await run(base, { title: '  Custom\n site  ', description: '', limit: 1 });
  assert.equal(override.title, 'Custom site');
  assert.equal(override.description, '');
});

test('concurrent fetching respects its cap and preserves sitemap order', async (t) => {
  const { base, maximum } = await fixture(t);
  const result = await run(base, { sitemap: base + '/concurrency.xml', concurrency: 2 });
  assert.equal(maximum(), 2);
  assert.deepEqual(result.sections[0].pages.map((page) => page.title), Array.from({ length: 6 }, (_, index) => `Page ${index}`));
});

test('failed page requests are recorded and missing home metadata falls back to the host', async () => {
  const fetchImpl = async (url) => {
    if (url.endsWith('/sitemap.xml')) return new Response('<urlset><url><loc>https://example.com/about</loc></url></urlset>');
    throw new Error('offline');
  };
  const result = await run('https://example.com/', { sitemap: 'https://example.com/sitemap.xml', fetchImpl });
  assert.equal(result.title, 'example.com');
  assert.equal(result.description, '');
  assert.deepEqual(result.sections, []);
  assert.deepEqual(result.skipped, [{ url: 'https://example.com/about', reason: 'offline' }]);
});
