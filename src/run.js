import { request, httpUrl, errorMessage } from './http.js';
import { discover } from './sitemap.js';
import { parsePage, hasNoindex, pageTitle, cleanText } from './page.js';
import { buildSections } from './build.js';

async function readPage(url, options) {
  try {
    const response = await request(url, options);
    if (response.status < 200 || response.status >= 300) return { reason: `HTTP ${response.status}` };
    if (!/^(text\/html|application\/xhtml\+xml)(?:\s*;|\s*$)/i.test(response.headers.get('content-type') || '')) {
      return { reason: 'Non-HTML content type' };
    }
    const metadata = parsePage(response.text);
    if (hasNoindex(response.headers.get('x-robots-tag') || '') || metadata.noindex) return { metadata, reason: 'noindex' };
    let canonical;
    if (metadata.canonical) {
      try { canonical = httpUrl(new URL(metadata.canonical, response.url)).href; }
      catch { return { reason: 'Invalid canonical URL' }; }
    }
    return { metadata, canonical };
  } catch (error) {
    return { reason: errorMessage(error) };
  }
}

export async function run(site, options = {}) {
  const { concurrency = 4, optional = [], progress = () => {} } = options;
  const base = httpUrl(site);
  const home = new URL('/', base).href;
  const { urls, truncated } = await discover(base, options);
  progress(`Found ${urls.length} sitemap URLs; reading pages`);
  const results = new Array(urls.length);
  let next = 0;
  async function worker() {
    while (next < urls.length) {
      const index = next++;
      results[index] = await readPage(urls[index], options);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, urls.length) }, worker));
  const homeIndex = urls.indexOf(home);
  const homeResult = homeIndex >= 0 ? results[homeIndex] : urls.length ? await readPage(home, options) : undefined;
  const title = cleanText(options.title ?? homeResult?.metadata?.siteTitle ?? '') || base.hostname;
  const description = cleanText(options.description ?? homeResult?.metadata?.description ?? '');
  const listed = new Set(urls);
  const skipped = [];
  const pages = [];
  for (const [index, url] of urls.entries()) {
    const result = results[index];
    let reason = result.reason;
    if (!reason && result.canonical && result.canonical !== url) {
      reason = listed.has(result.canonical) ? `Canonical URL is listed: ${result.canonical}`
        : `Canonical URL is not listed: ${result.canonical}`;
    }
    if (reason) skipped.push({ url, reason });
    else pages.push({ url, title: pageTitle(result.metadata.title, title, url), description: result.metadata.description });
  }
  progress(`Listed ${pages.length} pages; skipped ${skipped.length}`);
  return { title, description, sections: buildSections(pages, optional, urls), skipped, truncated };
}
