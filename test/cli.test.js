import test from 'node:test';
import assert from 'node:assert/strict';
import { main, parseArguments } from '../src/cli.js';
import { fixture } from './fixture.js';

function capture(extra = {}) {
  const output = { stdout: '', stderr: '' };
  return { output, io: { stdout: { write: (text) => { output.stdout += text; } },
    stderr: { write: (text) => { output.stderr += text; } }, ...extra } };
}

test('arguments validate options, repeated regexes and defaults', () => {
  assert.deepEqual(parseArguments(['https://www.example.com']), { site: 'https://www.example.com/', json: false,
    limit: 200, concurrency: 4, timeout: 10000, include: [], exclude: [], optional: [] });
  const options = parseArguments(['https://www.example.com', '--sitemap', 'https://www.example.com/map.xml',
    '--out', 'llms.txt', '--limit', '10', '--concurrency', '2', '--timeout', '500', '--title', 'Example',
    '--description', 'A site.', '--include', '^/blog', '--include', '^/about', '--exclude', 'draft',
    '--optional', 'archive', '--optional', 'old', '--json']);
  assert.equal(options.limit, 10);
  assert.equal(options.concurrency, 2);
  assert.equal(options.timeout, 500);
  assert.equal(options.sitemap, 'https://www.example.com/map.xml');
  assert.equal(options.out, 'llms.txt');
  assert.equal(options.title, 'Example');
  assert.equal(options.description, 'A site.');
  assert.equal(options.json, true);
  assert.deepEqual(options.include, [/^\/blog/, /^\/about/]);
  assert.deepEqual(options.exclude, [/draft/]);
  assert.deepEqual(options.optional, [/archive/, /old/]);
  assert.deepEqual(parseArguments(['--help']), { help: true });
});

test('help exits 0 and invalid usage exits 2 without running the builder', async () => {
  const runner = async () => { assert.fail('The builder must not run'); };
  const help = capture({ runner });
  assert.equal(await main(['--help'], help.io), 0);
  assert.match(help.output.stdout, /Usage: sitemap-to-llms-txt/);
  assert.equal(help.output.stderr, '');
  for (const args of [[], ['--unknown'], ['example.com'], ['ftp://example.com'],
    ['https://example.com', 'https://example.com/other'], ['https://example.com', '--timeout'],
    ...['0', '-1', '1.5', 'Infinity', '2147483648'].map((value) => ['https://example.com', '--timeout', value]),
    ['https://example.com', '--limit', '0'], ['https://example.com', '--limit', '9007199254740992'],
    ['https://example.com', '--concurrency', '0'], ['https://example.com', '--include', '['],
    ['https://example.com', '--exclude', '['], ['https://example.com', '--optional', '['],
    ['https://example.com', '--sitemap', 'ftp://example.com/sitemap.xml'], ['https://example.com', '--out', '']]) {
    const { output, io } = capture({ runner });
    assert.equal(await main(args, io), 2, args.join(' '));
    assert.equal(output.stdout, '');
    assert.match(output.stderr, /Usage:/);
  }
});

test('CLI emits Markdown and complete JSON with progress and skip count on stderr', async (t) => {
  const { base } = await fixture(t);
  const md = capture();
  assert.equal(await main([base, '--optional', '^/archive'], md.io), 0);
  assert.match(md.output.stdout, /^# Example\n/);
  assert.match(md.output.stdout, /## Optional/);
  assert.match(md.output.stderr, /Listed 7 pages; skipped 7/);
  const json = capture();
  assert.equal(await main([base, '--json', '--optional', '^/archive'], json.io), 0);
  const result = JSON.parse(json.output.stdout);
  assert.deepEqual(Object.keys(result), ['title', 'description', 'sections', 'skipped', 'truncated']);
  assert.equal(result.title, 'Example');
  assert.equal(result.description, 'A "useful" & simple site.');
  assert.deepEqual(result.sections.map((section) => section.name), ['Main pages', 'Blog', 'Case studies', 'Optional']);
  assert.deepEqual(result.sections[0].pages[0], { url: base + '/', title: 'Home', description: 'A "useful" & simple site.' });
  assert.equal(result.skipped.length, 7);
  assert.equal(result.truncated, false);
});

test('CLI returns 1 for no sitemap, no URLs or all pages skipped', async (t) => {
  const { base } = await fixture(t);
  for (const path of ['/absent.xml', '/empty.xml', '/all-skipped.xml']) {
    const { output, io } = capture();
    assert.equal(await main([base, '--sitemap', base + path, '--json'], io), 1);
    assert.deepEqual(JSON.parse(output.stdout).sections, []);
    assert.match(output.stderr, /No pages could be listed/);
  }
});

test('CLI exposes truncation and sends warnings to stderr', async (t) => {
  const { base } = await fixture(t);
  const { output, io } = capture();
  assert.equal(await main([base, '--limit', '1', '--json'], io), 0);
  const result = JSON.parse(output.stdout);
  assert.equal(result.truncated, true);
  assert.equal(result.sections[0].pages.length, 1);
  assert.match(output.stderr, /Warning: .*list was cut/);
});

test('--out writes the chosen format and leaves stdout empty', async (t) => {
  const { base } = await fixture(t);
  for (const json of [false, true]) {
    const written = [];
    const { output, io } = capture({ writeOutput: async (...args) => written.push(args) });
    assert.equal(await main([base, '--out', 'llms.txt', '--limit', '1', ...(json ? ['--json'] : [])], io), 0);
    assert.equal(output.stdout, '');
    assert.equal(written.length, 1);
    assert.equal(written[0][0], 'llms.txt');
    assert.equal(written[0][2], 'utf8');
    if (json) assert.equal(JSON.parse(written[0][1]).title, 'Example');
    else assert.match(written[0][1], /^# Example/);
  }
});

test('output and unexpected runner failures return 1 with a useful message', async (t) => {
  const { base } = await fixture(t);
  const failedWrite = capture({ writeOutput: async () => { throw new Error('write blocked'); } });
  assert.equal(await main([base, '--out', 'llms.txt', '--limit', '1'], failedWrite.io), 1);
  assert.match(failedWrite.output.stderr, /write blocked/);
  const failedRun = capture({ runner: async () => { throw new Error('unavailable'); } });
  assert.equal(await main(['https://example.com'], failedRun.io), 1);
  assert.match(failedRun.output.stderr, /unavailable/);
});
