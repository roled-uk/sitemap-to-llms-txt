import { createServer } from 'node:http';
import { gzipSync } from 'node:zlib';

export const paths = ['/', '/about', '/blog', '/blog/post', '/case-studies/project/detail',
  '/archive/old', '/untitled', '/meta-noindex', '/header-noindex', '/download', '/missing',
  '/alias', '/external-canonical', '/blog/post?view=full&sort=asc'];

export function urlset(urls) {
  return `<?xml version="1.0"?><urlset>${urls.map((url) => `<url><loc>${url.replace(/&/g, '&amp;')}</loc></url>`).join('')}</urlset>`;
}

export async function fixture(t, { robots = true } = {}) {
  const hits = [];
  let active = 0;
  let maximum = 0;
  let base;
  const instance = createServer((req, res) => {
    hits.push({ path: req.url, headers: req.headers });
    const xml = (text) => res.writeHead(200, { 'content-type': 'application/xml' }).end(text);
    const html = (text, headers = {}) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', ...headers }).end(text);
    const locs = (items) => `<sitemapindex>${items.map((item) => `<sitemap><loc>${base}${item}</loc></sitemap>`).join('')}</sitemapindex>`;
    if (req.url === '/robots.txt') {
      if (!robots) return res.writeHead(404).end();
      return res.writeHead(200, { 'content-type': 'text/plain' }).end(
        `User-agent: *\nsItEmAp: ${base}/index.xml\nSitemap: ${base}/extra.xml # another map\n`);
    }
    if (req.url === '/index.xml') return xml(locs(['/index.xml', '/plain.xml', '/compressed.xml.gz']));
    if (req.url === '/plain.xml') return xml(urlset([
      ...paths.slice(0, 5).map((path) => base + path), base + '/about#duplicate',
      'https://example.com/other-host', 'ftp://example.com/file', 'not a URL',
    ]));
    if (req.url === '/compressed.xml.gz') {
      return res.writeHead(200, { 'content-type': 'application/gzip' }).end(gzipSync(urlset(paths.slice(5).map((path) => base + path))));
    }
    if (req.url === '/encoded.xml') {
      return res.writeHead(200, { 'content-type': 'application/xml', 'content-encoding': 'gzip' })
        .end(gzipSync(urlset([base + '/about'])));
    }
    if (req.url === '/extra.xml') return xml(urlset([base + '/about']));
    if (req.url === '/sitemap.xml') return xml(urlset([base + '/about']));
    if (req.url === '/override.xml') return xml(urlset([base + '/untitled']));
    if (req.url === '/empty.xml') return xml('<urlset/>');
    if (req.url === '/all-skipped.xml') return xml(urlset([base + '/meta-noindex', base + '/missing']));
    if (req.url === '/bad.xml') return html('<html>Not a sitemap</html>');
    if (/^\/depth[0-4]\.xml$/.test(req.url)) {
      const depth = Number(req.url.match(/\d/)[0]);
      return xml(depth === 4 ? urlset([base + '/about']) : locs([`/depth${depth + 1}.xml`]));
    }
    if (req.url === '/slow-headers') return;
    if (req.url === '/slow-body') { res.writeHead(200); res.write('partial'); return; }
    if (req.url === '/redirect') return res.writeHead(302, { location: '/about' }).end();
    if (req.url === '/') return html('<head><title>Welcome to Example</title><meta property="og:site_name" content="Example"><meta property="og:title" content="Home | Example"><meta name="description" content="A &quot;useful&quot; &amp; simple site."></head>');
    if (req.url === '/about') return html('<head><title>About - Example</title><meta name="description" content="Meet&nbsp;us &#38; our &#x74;eam."></head>');
    if (req.url === '/blog') return html('<title>Blog | Example</title>');
    if (req.url === '/blog/post') return html('<title>Ignored</title><meta content="A [guide] &amp; tips | Example" property="og:title"><meta property="og:description" content="It&#39;s easy &ndash; really &mdash; that&rsquo;s all.">');
    if (req.url === '/case-studies/project/detail') return html('<title>Project | Example</title><meta name="description" content="A nested case study.">');
    if (req.url === '/archive/old') return html('<title>Old page | Example</title><meta name="description" content="An older page.">');
    if (req.url === '/untitled') return html('<p>No metadata</p>');
    if (req.url === '/meta-noindex') return html('<title>Hidden</title><meta content="follow, NOINDEX" name="ROBOTS">');
    if (req.url === '/header-noindex') return html('<title>Hidden</title>', { 'x-robots-tag': 'noindex, follow' });
    if (req.url === '/download') return res.writeHead(200, { 'content-type': 'application/pdf' }).end('not HTML');
    if (req.url === '/alias') return html('<title>Duplicate</title><link href="/about" rel="alternate canonical">');
    if (req.url === '/external-canonical') return html('<title>Duplicate</title><link rel="canonical" href="https://example.com/unlisted">');
    if (req.url === '/blog/post?view=full&sort=asc') return html('<title>Full post | Example</title><link rel="canonical" href="/blog/post">');
    if (/^\/concurrent\/\d+$/.test(req.url)) {
      active++;
      maximum = Math.max(maximum, active);
      const number = Number(req.url.split('/').at(-1));
      return setTimeout(() => { active--; html(`<title>Page ${number}</title>`); }, (6 - number) * 10);
    }
    if (req.url === '/concurrency.xml') return xml(urlset(Array.from({ length: 6 }, (_, index) => `${base}/concurrent/${index}`)));
    return res.writeHead(404, { 'content-type': 'text/html' }).end('<title>Missing</title>');
  });
  await new Promise((resolve) => instance.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${instance.address().port}`;
  t.after(() => new Promise((resolve, reject) => {
    instance.close((error) => error ? reject(error) : resolve());
    instance.closeAllConnections();
  }));
  return { base, hits, maximum: () => maximum };
}
