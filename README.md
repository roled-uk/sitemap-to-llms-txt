# sitemap-to-llms-txt

[![CI](https://github.com/roled-uk/sitemap-to-llms-txt/actions/workflows/ci.yml/badge.svg)](https://github.com/roled-uk/sitemap-to-llms-txt/actions/workflows/ci.yml) [![Licence: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Build an llms.txt file from a website's XML sitemap and page metadata, helping developers and site owners prepare a concise guide to their content for language models. [llms.txt](https://llmstxt.org/) is a proposed Markdown format for providing that guidance. The tool works with any CMS, including Drupal, WordPress and static sites, because it only reads the public sitemap and pages.

Node.js 20 or newer is required; there are no runtime dependencies or build step.

## What it does

- Finds sitemap URLs in robots.txt, falling back to `/sitemap.xml`, and follows sitemap indexes and gzip files.
- Reads page titles and descriptions, groups links by their first path segment and can place selected pages in an Optional section.
- Skips failed or non-HTML pages, pages marked noindex and pages whose canonical URL differs from the sitemap URL.
- Produces Markdown or JSON, with progress and warnings on standard error.

## Usage

Run directly from GitHub, or from a clone:

```sh
npx github:roled-uk/sitemap-to-llms-txt https://example.com --out llms.txt
node bin/sitemap-to-llms-txt.js https://example.com --out llms.txt
```

The site title comes from the home page's `og:site_name` or `<title>`, falling back to the hostname. The site description comes from its description or `og:description` metadata. Use `--title` and `--description` to override these, for example when the home page title is not the site name.

To generate a file each week and upload it as an artefact:

```yaml
name: Generate llms.txt
on:
  schedule:
    - cron: '0 7 * * 1'
  workflow_dispatch:
permissions:
  contents: read
jobs:
  generate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/setup-node@v7
        with:
          node-version: '22'
      - run: npx github:roled-uk/sitemap-to-llms-txt#v1.0.0 https://example.com --out llms.txt
      - uses: actions/upload-artifact@v7
        with:
          name: llms-txt
          path: llms.txt
```

## Options

Supply exactly one HTTP or HTTPS site URL. Options with values follow the option name.

| Option | Description |
| --- | --- |
| `--sitemap URL` | Use this sitemap instead of robots.txt discovery. |
| `--out PATH` | Write to a file instead of standard output. |
| `--limit NUMBER` | Maximum sitemap pages to collect; default `200`. |
| `--concurrency N` | Concurrent page requests; default `4`. |
| `--timeout MS` | Timeout per request in milliseconds; default `10000`. |
| `--title TEXT` | Override the site title. |
| `--description TEXT` | Override the site description. |
| `--include REGEX` | Include matching paths and queries; repeatable, with matches combined using OR. |
| `--exclude REGEX` | Exclude matching paths and queries; repeatable, and takes precedence over include. |
| `--optional REGEX` | Place matching pages in Optional; repeatable. |
| `--json` | Output JSON instead of Markdown. |
| `--help`, `-h` | Show help. |

Numbers must be positive integers. Regular expressions use JavaScript syntax and match the path and query, not the host. JSON contains `title`, `description`, `sections`, `skipped` with reasons, and `truncated`.

Illustrative Markdown output, based on page metadata:

```markdown
# Example

> A useful site.

## Main pages

- [Home](https://example.com/): A useful site.
- [About](https://example.com/about): Meet our team.

## Blog

- [A guide](https://example.com/blog/guide)
```

Exit codes: **0** means at least one page was listed, or help was shown; **1** means no pages were listed or a build/write failed; **2** means invalid usage. When no pages are listed, no output is written unless `--json` is used. Warnings and skipped pages alone do not cause failure.

## Limitations

Only sitemap page URLs on the supplied host are collected. Sitemap indexes are followed up to three levels below a root, and the page limit can truncate the list. The tool reads returned HTML without rendering JavaScript; it does not validate XML or discover links beyond the sitemap. It uses GET requests, follows redirects and sends no credentials. Review the generated file before publishing it.

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md) for development guidance and [SECURITY.md](SECURITY.md) for vulnerability reporting. This project is licensed under the [MIT licence](LICENSE).
