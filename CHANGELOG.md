# Changelog

All notable changes to this project are documented here, following the Keep a
Changelog format. Versions follow Semantic Versioning.

## [1.0.0] - 2026-12-18

### Added

- A Node.js CLI that builds llms.txt from public sitemaps and page metadata, without runtime dependencies or a build step.
- robots.txt sitemap discovery, a `/sitemap.xml` fallback, sitemap indexes and gzip support.
- Page title and description extraction, path-based sections and an optional section.
- Skipping of failed, non-HTML, noindex and non-canonical pages.
- Configurable sitemap, output file, page limit, concurrency, timeout, metadata overrides and path filters.
- Markdown and JSON output, warnings, progress and exit codes for automation, with tests using the built-in Node.js test runner.

[1.0.0]: https://github.com/roled-uk/sitemap-to-llms-txt/compare/v1.0.0
