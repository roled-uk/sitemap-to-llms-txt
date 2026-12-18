import { parseArgs } from 'node:util';
import { writeFile } from 'node:fs/promises';
import { httpUrl, errorMessage } from './http.js';
import { run } from './run.js';
import { markdown } from './build.js';

export const usage = `Usage: sitemap-to-llms-txt <url> [options]

  --sitemap URL       Use this sitemap instead of robots.txt discovery
  --out PATH          Write output to this file instead of stdout
  --limit NUMBER      Maximum pages to collect (default: 200)
  --concurrency N     Concurrent page requests (default: 4)
  --timeout MS        Timeout per request (default: 10000)
  --title TEXT        Override the site title
  --description TEXT  Override the site description
  --include REGEX     Include matching paths and queries (repeatable, ORed)
  --exclude REGEX     Exclude matching paths and queries (repeatable)
  --optional REGEX    Place matching pages in Optional (repeatable)
  --json              Output JSON instead of Markdown
  --help, -h          Show this help

Example: sitemap-to-llms-txt https://www.example.com --out llms.txt
`;

export function parseArguments(args) {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, strict: true,
    options: { sitemap: { type: 'string' }, out: { type: 'string' },
      limit: { type: 'string', default: '200' }, concurrency: { type: 'string', default: '4' },
      timeout: { type: 'string', default: '10000' }, title: { type: 'string' }, description: { type: 'string' },
      include: { type: 'string', multiple: true }, exclude: { type: 'string', multiple: true },
      optional: { type: 'string', multiple: true }, json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } });
  if (values.help) return { help: true };
  if (positionals.length !== 1) throw new Error('Provide exactly one http or https site URL');
  const options = { site: httpUrl(positionals[0]).href, json: values.json || false };
  for (const key of ['limit', 'concurrency', 'timeout']) {
    const number = Number(values[key]);
    const maximum = key === 'timeout' ? 2147483647 : Number.MAX_SAFE_INTEGER;
    if (!/^\d+$/.test(values[key]) || !Number.isSafeInteger(number) || number < 1 || number > maximum) {
      throw new Error(`--${key} must be an integer from 1 to ${maximum}`);
    }
    options[key] = number;
  }
  for (const key of ['include', 'exclude', 'optional']) {
    options[key] = (values[key] || []).map((pattern) => {
      try { return new RegExp(pattern); } catch { throw new Error(`Invalid --${key} regular expression`); }
    });
  }
  if (values.sitemap !== undefined) options.sitemap = httpUrl(values.sitemap).href;
  if (values.out !== undefined) {
    if (!values.out.trim()) throw new Error('--out must be a file path');
    options.out = values.out;
  }
  for (const key of ['title', 'description']) if (values[key] !== undefined) options[key] = values[key];
  return options;
}

export async function main(args, { stdout = process.stdout, stderr = process.stderr,
  runner = run, writeOutput = writeFile } = {}) {
  let options;
  try { options = parseArguments(args); }
  catch (error) { stderr.write(`${error.message}\n${usage}`); return 2; }
  if (options.help) { stdout.write(usage); return 0; }
  try {
    const result = await runner(options.site, { ...options,
      warn: (message) => stderr.write(`Warning: ${message}\n`),
      progress: (message) => stderr.write(`${message}\n`) });
    const success = result.sections.some((section) => section.pages.length);
    if (!success) stderr.write('No pages could be listed\n');
    if (!success && !options.json) return 1;
    const output = options.json ? `${JSON.stringify(result, null, 2)}\n` : markdown(result);
    if (options.out !== undefined) await writeOutput(options.out, output, 'utf8');
    else stdout.write(output);
    return success ? 0 : 1;
  } catch (error) {
    stderr.write(`Could not build llms.txt: ${errorMessage(error)}\n`);
    return 1;
  }
}
