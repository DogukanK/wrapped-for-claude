# Contributing

Thanks for helping. Issues, ideas and pull requests are all welcome.

## Run it

Go 1.24 or newer. Everything is vendored, so no network is needed to build.

    go build -mod=vendor -o wrapped .
    ./wrapped local --dry-run          # what the page would get, nothing opens
    ./wrapped local --offline          # the whole story, served from this computer
    go vet -mod=vendor ./... && go test -mod=vendor -race ./...

Open `http://127.0.0.1:<port>/?demo` from the local server, or https://wrapped.kurnaz.dev/?demo, to see the
story with sample data.

## Where things live

| Path | What |
| --- | --- |
| `scan.go` | reads Claude Code data on this computer and adds it up |
| `local.go` | `wrapped local`: the terminal flow and the local page server |
| `main.go`, `link.go`, `blob.go`, `kv.go` | the public site: share cards, phone links, installers |
| `og.go` | the PNG card behind every share link |
| `web/app.js` | the story, badges, classes, cards and all UI strings |
| `testdata/scan.golden.json` | the aggregate schema shared by `scan.go` and `web/app.js` |

After an intended schema change, run `go test ./... -update` and commit the new golden file.

## Good first contributions

- **Translate the story.** Strings live in `web/app.js` under `en:` and `tr:`. Copy `en`, translate the
  values, keep every `{placeholder}`. Open a [translation issue](https://github.com/DogukanK/wrapped-for-claude/issues/new?template=translation.yml) first so two people do not translate the same language.
- **A new badge or class.** Say which totals it uses; it has to work from aggregates alone.
- **A new card design** for the share sheet.

## Ground rules

- Privacy first. Chat text, prompts, file paths, tool arguments and project names never leave the machine.
  If a change sends anything new, update "What leaves your machine" in the README in the same pull request.
- No new runtime dependencies without a good reason. The page has no build step.
- Screenshots and recordings use sample data only.
- Security problems go to [SECURITY.md](SECURITY.md), not to issues.

## Deploys and caching

A push to `main` deploys wrapped.kurnaz.dev only when it changes what the server serves: Go sources, `web/`,
`fonts/`, `vendor/`, `go.mod`, `go.sum`, `scripts/vercel-build.sh`, `vercel.json` or `.vercelignore`. Other
changes (plugin, packaging, CI, docs) skip the deploy; the rule is `ignoreCommand` in `vercel.json`.

The server is a Go function built by `scripts/vercel-build.sh`, billed only while it answers a request.

Cloudflare sits in front of Vercel and keeps the home page for 6 hours and other static files for 7 days at
its edge. It is not purged on deploy, so purge it when a deploy changes the home page or a file loaded without
`?v=`. Responses say how long each layer keeps them: `s-maxage` reaches Cloudflare as `CDN-Cache-Control`,
`Vercel-CDN-Cache-Control` holds files until the next deploy, and the home page loads its scripts and styles as
`?v=<hash>`. A file the home page loads must be listed in `newServer` in `main.go` to get a version.

By contributing you agree your work is released under the [MIT license](LICENSE) and that you follow the
[code of conduct](CODE_OF_CONDUCT.md).
