const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: ' ',
  ndash: '\u2013', mdash: '\u2014', rsquo: '\u2019', lsquo: '\u2018',
  ldquo: '\u201c', rdquo: '\u201d', hellip: '\u2026', copy: '\u00a9', reg: '\u00ae' };

export function decodeEntities(text) {
  return text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity, name) => {
    if (!name.startsWith('#')) return entities[name] ?? entity;
    const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
      ? String.fromCodePoint(code) : '\ufffd';
  });
}

export function cleanText(text = '') {
  return text.replace(/\s+/g, ' ').trim();
}

function attributes(tag) {
  const result = {};
  const pattern = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
  for (const match of tag.matchAll(pattern)) {
    const name = match[1].toLowerCase();
    if (!(name in result)) result[name] = decodeEntities(match[2] ?? match[3] ?? match[4] ?? '');
  }
  return result;
}

export function parsePage(html) {
  const source = html.replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
  const head = source.match(/<head\b[^>]*>([\s\S]*?)(?:<\/head\s*>|$)/i)?.[1] ?? source;
  const meta = new Map();
  let canonical = '';
  let noindex = false;
  for (const match of head.matchAll(/<(meta|link)\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi)) {
    const attrs = attributes(match[2]);
    if (match[1].toLowerCase() === 'meta') {
      const key = (attrs.name || attrs.property || '').toLowerCase();
      const content = cleanText(attrs.content);
      if (!meta.has(key) || !meta.get(key)) meta.set(key, content);
      if (key === 'robots' && hasNoindex(content)) noindex = true;
    } else if ((attrs.rel || '').toLowerCase().split(/\s+/).includes('canonical') && !canonical) {
      canonical = attrs.href || '';
    }
  }
  const title = cleanText(decodeEntities(head.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1] || ''));
  return { title: meta.get('og:title') || title, siteTitle: meta.get('og:site_name') || title,
    description: meta.get('description') || meta.get('og:description') || '',
    canonical, noindex };
}

export function hasNoindex(value) {
  return /\bnoindex\b/i.test(value);
}

export function pageTitle(title, siteTitle, url) {
  if (siteTitle) {
    const escaped = siteTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    title = title.replace(new RegExp(`\\s+(?:\\||-|\u2013|\u2014)\\s+${escaped}$`, 'i'), '').trim();
  }
  return title || new URL(url).pathname;
}
