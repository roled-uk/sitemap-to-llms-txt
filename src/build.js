import { matches } from './sitemap.js';
import { cleanText } from './page.js';

function segments(url) {
  return new URL(url).pathname.split('/').filter(Boolean);
}

export function buildSections(pages, optional = [], urls = pages.map((page) => page.url)) {
  const parents = new Set(urls.filter((url) => segments(url).length > 1).map((url) => segments(url)[0]));
  const main = [];
  const groups = new Map();
  const optionalPages = [];
  for (const url of urls) {
    const parts = segments(url);
    if (parts.length && parents.has(parts[0]) && !groups.has(parts[0])) {
      groups.set(parts[0], []);
    }
  }
  for (const page of pages) {
    if (matches(page.url, optional)) { optionalPages.push(page); continue; }
    const parts = segments(page.url);
    if (!parts.length || (parts.length === 1 && !parents.has(parts[0]))) {
      main.push(page);
    } else {
      if (!groups.has(parts[0])) groups.set(parts[0], []);
      groups.get(parts[0]).push(page);
    }
  }
  const sections = main.length ? [{ name: 'Main pages', pages: main }] : [];
  for (const [segment, grouped] of groups) {
    if (!grouped.length) continue;
    let label;
    try { label = decodeURIComponent(segment); } catch { label = segment; }
    label = cleanText(label.replace(/-/g, ' '));
    sections.push({ name: label.charAt(0).toUpperCase() + label.slice(1), pages: grouped });
  }
  if (optionalPages.length) sections.push({ name: 'Optional', pages: optionalPages });
  return sections;
}

export function markdown({ title, description, sections }) {
  const blocks = [`# ${title}`];
  if (description) blocks.push(`> ${description}`);
  for (const section of sections) {
    blocks.push(`## ${section.name}`);
    blocks.push(section.pages.map((page) => {
      const label = page.title.replace(/\\/g, '\\\\').replace(/[\[\]]/g, '\\$&');
      const url = page.url.replace(/\(/g, '%28').replace(/\)/g, '%29');
      return `- [${label}](${url})${page.description ? `: ${page.description}` : ''}`;
    }).join('\n'));
  }
  return `${blocks.join('\n\n')}\n`;
}
