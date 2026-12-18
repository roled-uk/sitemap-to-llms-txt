import test from 'node:test';
import assert from 'node:assert/strict';
import { discover, extractLocs, matches } from '../src/sitemap.js';
import { request, httpUrl } from '../src/http.js';
import { fixture, paths } from './fixture.js';

test('discovery uses every robots sitemap, follows indexes and gzip, and ignores repeats and other hosts', async (t) => {
  const { base, hits } = await fixture(t);
  const result = await discover(base);
  assert.deepEqual(result, { urls: paths.map((path) => base + path), truncated: false });
  assert.deepEqual(hits.map((hit) => hit.path), ['/robots.txt', '/index.xml', '/plain.xml', '/compressed.xml.gz', '/extra.xml']);
});

test('missing robots falls back to sitemap.xml and an override bypasses robots', async (t) => {
  const { base, hits } = await fixture(t, { robots: false });
  assert.deepEqual((await discover(base)).urls, [base + '/about']);
  assert.deepEqual(hits.map((hit) => hit.path), ['/robots.txt', '/sitemap.xml']);
  hits.length = 0;
  assert.deepEqual((await discover(base, { sitemap: base + '/override.xml' })).urls, [base + '/untitled']);
  assert.deepEqual(hits.map((hit) => hit.path), ['/override.xml']);
});

test('loc extraction handles XML entities, CDATA, namespaces and comments', () => {
  assert.deepEqual(extractLocs(`<?xml version="1.0"?><urlset>
    <!-- <loc>https://example.com/ignored</loc> -->
    <url><loc> https://example.com/?a=1&amp;b=&#50;&#x33; </loc></url>
    <url><loc><![CDATA[https://example.com/?a=1&b=2]]></loc></url>
    <sm:url><sm:loc>https://example.com/&quot;x&quot;&apos;y&apos;&lt;z&gt;</sm:loc></sm:url>
  </urlset>`), ['https://example.com/?a=1&b=23', 'https://example.com/?a=1&b=2', 'https://example.com/"x"\'y\'<z>']);
});

test('includes are ORed against paths and queries, excludes win, and limit reports a cut only on overflow', async (t) => {
  const { base } = await fixture(t);
  const filtered = await discover(base, { include: [/^\/blog/, /^\/about$/], exclude: [/view=full/] });
  assert.deepEqual(filtered.urls, ['/about', '/blog', '/blog/post'].map((path) => base + path));
  assert.equal(matches(base + '/about', [/127/]), false);
  assert.equal(matches(base + '/blog/post?view=full', [/view=full$/]), true);
  const warnings = [];
  const limited = await discover(base, { limit: 2, warn: (message) => warnings.push(message) });
  assert.deepEqual(limited, { urls: [base + '/', base + '/about'], truncated: true });
  assert.match(warnings.join('\n'), /list was cut.*--limit 2/);
  assert.equal((await discover(base, { sitemap: base + '/override.xml', limit: 1 })).truncated, false);
});

test('index recursion stops after three levels below its root', async (t) => {
  const { base, hits } = await fixture(t);
  const warnings = [];
  const result = await discover(base, { sitemap: base + '/depth0.xml', warn: (message) => warnings.push(message) });
  assert.deepEqual(result.urls, []);
  assert.deepEqual(hits.map((hit) => hit.path), ['/depth0.xml', '/depth1.xml', '/depth2.xml', '/depth3.xml']);
  assert.match(warnings.join('\n'), /depth limit/);
});

test('requests follow redirects, identify the tool and decompress both forms of gzip', async (t) => {
  const { base, hits } = await fixture(t);
  assert.match((await request(base + '/redirect')).text, /About/);
  for (const path of ['/compressed.xml.gz', '/encoded.xml']) {
    assert.match((await request(base + path)).text, /^<\?xml/);
  }
  for (const { headers } of hits) assert.equal(headers['user-agent'], 'sitemap-to-llms-txt');
  await request('https://example.com/', { fetchImpl: async (url, options) => {
    assert.equal(url, 'https://example.com/');
    assert.equal(options.redirect, 'follow');
    assert.equal(options.credentials, 'omit');
    assert.ok(options.signal instanceof AbortSignal);
    return new Response('ok');
  } });
});

test('timeouts cover headers and body reads', async (t) => {
  const { base } = await fixture(t);
  for (const path of ['/slow-headers', '/slow-body']) {
    await assert.rejects(request(base + path, { timeout: 50 }), /timed out after 50 ms/);
  }
});

test('missing, invalid and failed sitemaps warn and return no pages', async (t) => {
  const { base } = await fixture(t);
  for (const path of ['/absent.xml', '/bad.xml']) {
    const warnings = [];
    assert.deepEqual((await discover(base, { sitemap: base + path, warn: (message) => warnings.push(message) })).urls, []);
    assert.equal(warnings.length, 1);
  }
  const warnings = [];
  const result = await discover('https://example.com/', { fetchImpl: async () => { throw new Error('offline'); },
    warn: (message) => warnings.push(message) });
  assert.deepEqual(result.urls, []);
  assert.equal(warnings.length, 2);
  assert.ok(warnings.every((message) => message.includes('offline')));
});

test('URL validation rejects other schemes and credentials and strips fragments', () => {
  assert.equal(httpUrl('https://example.com/about#part').href, 'https://example.com/about');
  assert.throws(() => httpUrl('ftp://example.com/'), /Only http and https/);
  assert.throws(() => httpUrl('https://user:secret@example.com/'), /credentials/);
});
