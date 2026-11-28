# Development Notes

Gotchas, conventions, and lessons collected while building this codebase. New
entries go on top.

---

## Never open `posts.db` from the host while the container is up: the WAL is split

`docker-compose.yml` bind-mounts only `./posts.db`, not its directory. SQLite in
WAL mode keeps `posts.db-wal` and `posts.db-shm` beside the database file, so the
container's WAL lives in its own `/app` and the host's `posts.db-wal` is a
separate file next to the same main-file inode. The app's recent writes sit in
the container's WAL (checkpointed only occasionally); the host sees only the
main file, so a read from the host is stale and a write from the host is
invisible to the app. Worse, two WALs now point at one main file, and the next
container checkpoint can leave the host WAL to be replayed over the new pages.

I hit this fixing a link with `ssh cornhill` + Python: the `UPDATE` "succeeded",
the page kept serving the old link, and the backup taken the same way was two
days behind (82 posts vs 83 live). Do all reads and writes through the container
instead, e.g. `docker exec compostmodernism node -e` with `better-sqlite3`, and
take backups with its `.backup()` API (`docker cp` the result out). If a host-side
`posts.db-wal`/`-shm` has appeared, move it aside rather than deleting; the
container doesn't use it.

---

## Recreating a container whose bind-mounted file is missing makes Docker create a directory

During the cornhill cutover, the gateway bind-mounts
`~/sites/co-op.computer/Caddyfile.prod` into Caddy. I deleted that file (an
identical copy was tracked in git, and the checkout I ran next did not restore it,
because git saw no change), then ran `docker compose up -d --force-recreate` on the
gateway. A missing bind-mount source is not an error: Docker creates a
**directory** of that name, owned by root. Caddy then failed to load its config and
both sites refused connections on 443 for a few minutes, with live DNS already
pointing at the host.

Never delete a file a container bind-mounts, even when a copy exists elsewhere. If
it happens, `sudo rmdir` the directory, `git checkout -- <file>`, and recreate the
container. Check `stat -c %F <file>` ("regular file", not "directory") before any
`--force-recreate`.

---

## Moving the stack to a new host: state lives in bind mounts and project-named volumes

Found while planning the cornhill migration (Ubuntu 18.04 → 24.04):

- compostmodernism.org keeps its state in bind mounts (`./posts.db`, `./archive`),
  not Docker volumes. Don't `cp` a live `posts.db`: take a snapshot with SQLite's
  backup API (DEPLOY.md §10 step 3) and move that, or stop the container first.
  The ghost-inode trap above applies to a replaced file on the destination too.
- Compose names volumes `<project>_<volume>`, and the project name defaults to the
  checkout directory. The co-op stack's volumes are `coop_*` because it lives in
  `/opt/coop`, and the gateway mounts two of them as `external: true`. Moving the
  checkout without `name: coop` makes Compose create empty `co-opcomputer_*`
  volumes: the database comes up blank and nothing errors
  (allanlasser/co-op.computer#61).
- Docker's published ports bypass `ufw`. `ufw` only guards processes on the host,
  such as `sshd`; a container's `ports:` entry is reachable even when `ufw` says
  deny.
- The "Docker Compose v1" entry below is historical, and partly wrong: on 2026-11-25
  `docker-compose --version` on cornhill reported v2.29.2 (the standalone binary),
  while the daemon was still 18.09. The new host has only the `docker compose`
  plugin, so
  `scripts/deploy.sh` has to change when it goes live.

---

## Svelte `bind:value` on `<select>` doesn't fire in happy-dom

`fireEvent.change(select, { target: { value: '7' } })` updates `select.value`, but
a Svelte 5 `bind:value` on the `<select>` never sees it, and neither did a function
binding. Svelte's select binding reads the selected option via `:checked`, which
happy-dom doesn't keep in step. Setting `option.selected = true` didn't help either.
Use `value={x}` plus an `onchange` that reads `e.currentTarget.value`, which
works in both happy-dom and real browsers, for any `<select>` that tests need to
drive.

---

## The nightly backup never ran: a devDependency, an unwritable log, and tests that didn't run

Issue #13. Three things stacked, and each hid the others:

- `adm-zip` was a devDependency. The Dockerfile's builder stage runs
  `npm prune --omit=dev` and the runtime copies that `node_modules`, so anything a
  `docker exec`'d script imports must be in `dependencies`. `tsx` is, which is why
  only this one package was missing.
- The cron redirected to `/var/log/...`, which `allan` can't write. The shell fails
  on the redirect before `docker exec` runs, so there was no error in any log.
- `vite.config.ts` only included `src/**/*.test.ts`, so `scripts/*.test.ts` never
  ran under `npm test`. Green CI said nothing about the backup script.

Any script run via `docker exec` shares the first trap (`import-sanity.ts` imports
`@sanity/client`, still a devDependency). After a deploy, run the job once by hand
and look for the zip; a cron that has never logged anything has never run.

---

## `updatePost` overwrites omitted fields with null; the PATCH route hides this

`db.updatePost` writes `title = update.title ?? null` and `url = update.url ?? null`,
so any caller that passes only some fields wipes the rest. `PATCH /api/post/[slug]`
is safe only because the route merges the existing row in first. `publish-drafts.ts`
called `updatePost(slug, { body, draft: 0 })` and silently erased the title and link
URL of all 34 imported posts, while its own log lines (printed from the in-memory
row) still showed the titles. `validate-import` ran *before* publishing, so it
couldn't catch it either. To change one column, add a narrow db method (see
`publishPost`) instead of calling `updatePost`. After any bulk script, spot-check
field values in the database, not just counts and log output.

---

## `npm test` does not type-check; fixtures drift when a type gains a required field

Adding required `draft: number` to `PostRow` left every hand-built `Post` fixture
in the route tests invalid, yet all 383 tests stayed green — vitest strips types.
Only `npm run check` caught it (8 fixtures). Run both after touching a shared
type, and pipe `check` through `grep -E "ERROR|COMPLETED"` — its output is long
and an early `head`/`tail` hides some of the errors.

---

## Draft visibility is opt-in, and scripts hard-code `posts.db` in the cwd

Public lookups (`getPostBySlug`, `getPostById`, redirects, tags, cadence) exclude
`draft = 1` rows by default; callers that must see drafts pass
`{ includeDrafts: true }`. When adding a query over `posts`, add the `draft = 0`
filter and a test — a forgotten filter leaks an unpublished post at its permalink
and in the feed. Separately, every script and the app open `join(process.cwd(),
'posts.db')`, so there is no env switch to point the import at a scratch DB: run
it from a git worktree holding a copy (`sqlite3 posts.db ".backup 'copy.db'"`
is safe even while the dev server has the file open).

---

## Sanity file attachments are links, not blocks

Sanity images arrive as `image` blocks (re-encoded and uploaded by
`ensureImage`), but PDFs and other files appear as ordinary link annotations
whose `href` is `https://cdn.sanity.io/files/…`. They survive a naive import
as dead-end Sanity URLs. `portableTextToMarkdown` takes a `fileHandler` that
rewrites those hrefs; `validate-import.ts` flags any `sanity.io` left behind.

---

## iOS fills a transparent apple-touch-icon with black

`apple-touch-icon` originally pointed at `favicon.png`, a dark-brown symbol
on a transparent background. iOS doesn't composite touch icons onto
anything light: transparent pixels become black, so the home-screen icon
was a near-invisible brown-on-black blob.

The fix is a dedicated `static/apple-touch-icon.png` with **no alpha
channel** (sharp's `.removeAlpha()`; `file` should report `RGB`, not
`RGBA`). Keep it square-cornered with the symbol inset (~72%): iOS applies
its own rounded mask and would clip artwork that runs to the edges. To
regenerate after a favicon change, tint the favicon's pixels white, resize
to 130px, and composite it centered on a 180×180 `#0f4d3c` canvas.

---

## The nightly archive is a zip, not a git-committed tree

Phase 7 was specified as "write `archive/YYYY/MM/DD/slug.md` per post, then
`git add archive/ && git commit && git push`" — making git the canonical
backup surface. The script shipped that way and ran nightly for months.

What it actually did: nothing. `archive/` is listed in `.gitignore`
("Local backups — markdown export of all posts, persisted via bind mount"),
added later when the directory was first bind-mounted into the container.
Every nightly run logged "No git changes to commit" and the README/SPEC
"source of truth in git" wording was load-bearing fiction.

The lesson: when SPEC says "X is the durability layer", grep `.gitignore`,
`docker-compose.yml`, and the actual script output to confirm — not just
the prose in SPEC.md.

Phase 18 (2026-05-23) replaced the per-file write + git push with a single
`archive/YYYY-MM-DD.zip` per night (`posts.db` + a `posts/YYYY/MM/DD/slug.md`
tree inside), mirrored to R2 at `backups/YYYY-MM-DD.zip`. Two independent
durability surfaces, no git involvement, and each individual zip is a
complete restore source.

A side question came up about copying `static.compostmodernism.org` media
into the archive. Rejected: Cloudflare R2 is the durability layer for
media, and rewriting URLs in the markdown would diverge the archive from
what's in the live DB — a one-way door for a hypothetical restore.

## Freeze shortlink tokens BEFORE changing the Sqids encoder config

The short-URL service (`/p/[token]`) decodes tokens with the Sqids config in
`src/lib/shortid.ts` (alphabet + minLength). The config is effectively a
schema: changing any of it invalidates every previously shared short link
unless you persist the old tokens first.

The procedure:

1. Run `npx tsx scripts/freeze-shortlink-tokens.ts` on the deployed db. This
   walks every post and writes `(encodeId(id), id)` into `shortlink_redirects`
   under the *current* config. Idempotent — safe to re-run.
2. Then change the alphabet / minLength in `src/lib/shortid.ts`.
3. Deploy.

After deploy, the `/p/[token]` resolver tries `decodeId` first (new config),
falls back to `shortlink_redirects` for tokens shared under the old config.
Both keep working.

The same pattern applies if you ever want to rotate the encoder for opacity
reasons — freeze, change, deploy.

If you change the config without freezing first, every shared short URL
becomes a 404. There is no recovery short of restoring an old DB and running
the freeze retroactively against it.

## adapter-node has its own body-size limit, separate from Caddy

SvelteKit's `@sveltejs/adapter-node` enforces a request body limit
*inside* the Node process, defaulting to **512 KB**, regardless of any
upstream reverse-proxy config. Caddy's `request_body { max_size 20MB }`
in the Caddyfile sets the *outer* gate; if the inner gate is smaller,
adapter-node returns a 500 with
`Content-length of N exceeds limit of 524288 bytes` before the route
handler ever runs — and the response is unhelpfully a 500 (not 413),
making the trail back to the limit easy to miss.

Two limits, two layers, must be kept in sync:

| Layer | Setting | Location |
|---|---|---|
| Reverse proxy | `request_body { max_size 20MB }` | `Caddyfile` |
| Node runtime | `BODY_SIZE_LIMIT=20971520` | `docker-compose.yml` (env) |

The Node limit is set as an env var in `docker-compose.yml`'s
`environment:` block rather than `.env`, because it's repo-level config
that has to match the Caddyfile, not a per-environment secret. Use
`Infinity` to disable the inner limit entirely (only sensible if you
trust the upstream proxy unconditionally — generally a bad idea).

---

## Single-file bind mounts are pinned by inode, not path

The gateway mounts our Caddyfile as a single file:

```
~/sites/compostmodernism.org/Caddyfile:/etc/caddy/sites/compostmodernism.org.caddy:ro
```

Docker resolves that source path **once at container-create time** and
captures the resulting inode. From then on, the container is bound to
the inode, not the path. Editing tools (`git checkout`, `vim` with its
default write-temp-then-rename behaviour, `sed -i`, etc.) almost always
*replace* the file rather than modifying it in place, which means the
host now has a *new* inode at the same path while the container keeps
serving the old inode's content. `caddy reload` reads from inside the
container, sees the old content, and dutifully reloads a no-op.

Symptom: edit the host Caddyfile, run `caddy reload`, watch the change
not take effect. `docker exec gateway cat /etc/caddy/sites/<site>.caddy`
prints the *old* content even though `cat` on the host prints the new
content — same path, different inodes, no warning anywhere.

**Workaround until the gateway mount is restructured:** any time the
Caddyfile changes on disk, run `docker restart gateway` (not
`caddy reload`). The restart re-resolves the bind-mount source against
the current path and picks up the new inode.

**Proper fix (deferred):** the gateway should mount the *directory*
containing per-site Caddyfiles, not each file individually. Directory
mounts are re-traversed on every access, so inode swaps inside them
propagate immediately. Restructuring requires moving each site's
Caddyfile into its own subdirectory (so the gateway can mount a
predictable layout) — out of scope while the gateway hosts unrelated
projects.

**Diagnostic shortcut:** if you suspect this, compare inodes —
`stat -c '%i' ~/sites/compostmodernism.org/Caddyfile` on the host and
`docker exec gateway stat -c '%i' /etc/caddy/sites/compostmodernism.org.caddy`.
Different numbers means the mount is stale.

---

## VPS is on Docker Compose v1, not v2

On the deploy host (cornhill, Ubuntu 18.04), the only working invocation
is the hyphenated `docker-compose` (Python v1, 1.x). The modern
`docker compose` subcommand is unavailable because the host's Docker
Engine is 18.09 — older than the plugin discovery mechanism (introduced
in Docker 20.10, October 2020). Installing `docker-compose-plugin` via
apt lays down `/usr/libexec/docker/cli-plugins/docker-compose`, but the
ancient docker CLI doesn't know to scan that directory, so
`docker compose version` still fails with "compose is not a docker
command."

What we ship: `scripts/deploy.sh` and DEPLOY.md call `docker-compose`
(hyphenated). The v1 binary is good enough for this project's compose
file (no v2-only features used) and stays out of the way until we have a
maintenance window to upgrade Docker Engine. Compose v2 supports Docker
Engine 18.06+ so upgrading the daemon would unlock the modern CLI; the
reason not to do it during first-deploy is that it restarts every
container managed by the daemon (including unrelated sites behind the
shared gateway).

---

## Vitest 4 + Vite 8 upgrade: three things that bit us

When taking the May 2026 upgrade (`vite 5 → 8`, `vitest 1 → 4`,
`@sveltejs/vite-plugin-svelte 4 → 7`, `@vitest/coverage-v8 1 → 4`) on
the `deps-vite-vitest-upgrade` branch, three breakages surfaced that
aren't loud in the upstream changelogs.

1. **`/// <reference types="vitest" />` no longer augments `vite`'s
   `defineConfig`.** The `test` key is now part of `vitest/config`,
   not added to the `vite` module via ambient declaration. Fix:
   `import { defineConfig } from 'vitest/config'` in `vite.config.ts`
   and drop the triple-slash. Symptom: `svelte-check` reports
   `Object literal may only specify known properties, and 'test' does
   not exist in type 'UserConfigExport'`.

2. **`environmentMatchGlobs` was removed in vitest 4.** Tests that
   need a DOM (anything rendering Svelte components in
   `*.svelte.test.ts`) silently fall back to the default `node`
   environment and crash with `ReferenceError: document is not
   defined` inside `@testing-library/svelte-core/setup.js`. Fix:
   configure `test.projects` with one project per environment —
   `node` for `*.test.ts` excluding `*.svelte.test.ts`, and
   `happy-dom` for `*.svelte.test.ts`.

3. **`vi.fn(() => obj)` is no longer constructable with `new`.**
   Arrow functions have no `[[Construct]]` slot at the JS level;
   vitest 3 worked around this internally, vitest 4 propagates the
   underlying `TypeError: ... is not a constructor`. Fix: any
   `vi.mock` that stubs a class (e.g. `S3Client` and the command
   classes from `@aws-sdk/client-s3`) must use a `function`
   expression or `class`. Vitest emits a hint warning: *"The vi.fn()
   mock did not use 'function' or 'class' in its implementation."*

Also worth knowing:

- `--reporter=basic` was removed in vitest 4 (the default reporter
  changed). Drop the flag.
- `cookie` is pinned to `^0.7.0` via `package.json#overrides` because
  `@sveltejs/kit@2` still ships an older transitive version. The
  override is the upstream-recommended workaround until SvelteKit 3.

---

## Helpers exported from `+server.ts` must start with `_`

Vitest happily imports `buildFeed` from a `+server.ts` file and the test
suite goes green — but the first real request to that route 500s with
`Invalid export 'buildFeed'`. SvelteKit only allows the HTTP method
handlers (`GET`, `POST`, …), a small set of config exports
(`prerender`, `trailingSlash`, `config`, `entries`, `fallback`), or
*anything prefixed with `_`*. The validator runs at request time, not
build time and not at type-check, so neither `npm test` nor `npm run
check` catches it.

Convention for this codebase: any helper you want to keep colocated in
the route file but also import from a test — prefix it with `_` and
re-alias on import (`import { _buildFeed as buildFeed } from './+server'`).

Caught during Phase 15 (RSS feed) on the manual browser pass. Reinforces
the standing rule that UI/route work isn't done until you've hit the
route in a browser.

---

## Inline editing was a tax we couldn't justify

Phases 11, 11.1, and 12 added per-post inline Edit and an inline "+ New post"
composer to the public feed. Two commits in (`efa8c24`, `5875b3c`), the cost
shape became obvious: `FeedItem` carried two render paths (read view + form),
`PostForm` grew five extra props (`onCancel`, `hideActions`, `formId`, plus
bindable `imageModalOpen` / `submitting` / `saved`), and the home page held
mutable feed state seeded via `untrack` to survive prop refreshes. Every
public-route component had to know about admin mode.

Commit `7d50b6f` ripped it out. Hosts now just link to
`/admin/posts/[slug]` and `/admin/posts/new`. The standalone admin pages
already render a `<PostForm>` and already handle every edge case (validation,
slug rename, delete, image upload). For the volume of editing this site sees,
one extra click is not a problem worth that much code.

If you find yourself reaching for inline editing again: measure the editing
volume first, and budget for the test churn (the rollback deleted ~7
component tests that were specifically about admin-aware rendering).

---

## Slug redirects point to `post_id`, not to a path string

`slug_redirects` rows store `(old_year, old_month, old_day, old_slug, post_id)`
and the route loader resolves the *current* canonical URL by joining through to
`posts` and calling `permalink(post)`. This is deliberate, and there's a
tempting wrong alternative worth being explicit about.

The wrong alternative is to store a destination path string (e.g.
`new_path: '/2026/05/19/greetings'`). It seems simpler — the loader can just
return the stored string — but it makes successive renames painful:
`foo → bar → baz` requires either walking the chain at request time (with a
loop guard for cycles) or running an UPDATE across every prior ledger row
each time you rename. Both are extra moving parts that can drift.

Pointing at `post_id` makes the chain collapse automatically: every redirect
through any old slug resolves to the post's *current* path via a single JOIN.
Cycles are impossible by construction (you can't follow a chain that doesn't
exist).

The trade is one extra JOIN per redirect lookup — cheap, and only on the 404
path. The lookup is indexed on the full tuple, so misses (the common case for
real 404s) are also cheap.

If you ever consider switching to path-string storage, re-read this and the
"chains" section of PLAN.md §Phase 13 first.

---

## Keep `node:*` imports out of any module the client may import

`src/lib/slug.ts` used to `import { createHash } from 'node:crypto'` for
`hashSlug()`. That was fine while `slug.ts` was only imported by server
code (db.ts, route loaders). Once Phase 11/12 made `slugify` and
`permalink` reachable from a `.svelte` component (for client-side
post-save updates and inline composing), Vite's client bundler tried to
include the whole module — `node:crypto` got externalized — and the
browser console showed:

> Module "node:crypto" has been externalized for browser compatibility.
> Cannot access "node:crypto.createHash" in client code.

The fix is to split: any module that may be imported from a `.svelte`
component must stay browser-safe. `hashSlug` now lives in `src/lib/hash.ts`
(Node-only, imported only by `db.ts`); `src/lib/slug.ts` is pure JS that
works in either environment.

When importing helpers into a Svelte component, eyeball the source: if
it has a top-level `node:*` import, it doesn't belong in client code
without a split.

---

## `+page.server.ts` and `+server.ts` reject unknown named exports

SvelteKit validates the exports of every `+page.server.ts`, `+layout.server.ts`,
and `+server.ts` module against a fixed whitelist. Anything else throws at
request time as `Error: Invalid export 'X' in src/routes/.../+page.server.ts`,
which surfaces as a generic 500 because SvelteKit hides the underlying
message in production-style responses.

Allowed unprefixed exports:

- `+page.server.ts` / `+layout.server.ts`: `load`, `actions`, `prerender`,
  `csr`, `ssr`, `trailingSlash`, `config`, `entries`.
- `+server.ts`: the HTTP method handlers (`GET`, `POST`, …), plus `prerender`,
  `csr`, `ssr`, `trailingSlash`, `config`, `entries`, `fallback`.

Anything else **must** be prefixed with `_` — those are treated as private
and skipped by the validator. Example we hit during Phase 10: a `PER_PAGE`
constant exported from `+page.server.ts` so tests could import it. The fix
is to rename to `_PER_PAGE` and update the test imports; SvelteKit then
leaves it alone. Validation only fires when the request actually hits the
route, so this is invisible in `npm test` (which imports the module
directly) and `npm run check` — only manual browser navigation surfaces it.

### Diagnosing the generic 500

Vite's dev log doesn't print these errors by default, and the response body
is just `{"message":"Internal Error"}`. To see the underlying exception,
add a `handleError` hook temporarily:

```ts
// src/hooks.server.ts
export const handleError: HandleServerError = ({ error, event }) => {
  console.error('[handleError]', event.url.pathname, error);
  return { message: 'Internal Error' };
};
```

Hit the failing route, read the dev-server log, then remove the hook.

---

## Image replace overwrites the same R2 key — beware browser/CDN caches

`POST /api/images/[id]/replace` uploads new bytes to the **same** R2 key as
the existing image. This is deliberate: the public URL is unchanged, so every
post that already references the image in its markdown body keeps working
without any rewrite. It's why the gallery's "Replace" action is the safe
default when an image is referenced by posts.

The tradeoff: browsers, intermediate caches, and any CDN in front of R2 may
keep serving the **old** bytes for as long as the response was cached. R2's
public bucket sets `ETag` from the object's MD5, so a conditional request
will revalidate — but a fresh GET that hits a cached copy won't notice the
swap.

Practical implications:

- After a replace, hard-refresh (Cmd-Shift-R) any page that displays the
  image before deciding whether the new bytes look right.
- If you ever put Cloudflare's CDN (or any caching layer) in front of R2,
  purge the affected URL after a replace, or move to versioned keys
  (`?v=<uploaded_at>`) so the URL changes on each replace.

If you genuinely want a *different* URL, use Delete (with `?force=true` if
the image is referenced) and re-upload via `POST /api/upload`, then update
the referencing posts.

---

## Ghost inodes: restart the dev server after wiping `posts.db`

Any workflow that deletes `posts.db` while a long-running process has it open
(e.g. `rm posts.db && tsx scripts/init-db.ts`) produces two files at the same
path. The dev server keeps writing to the *old* one and nothing complains
until you investigate why the UI doesn't reflect what's on disk.

### Why

On Unix-like systems (macOS included), a filename is just a pointer to an
**inode** that holds the actual bytes. `rm` removes the directory entry but
leaves the inode alive as long as any process holds an open file descriptor
on it. The OS only frees the inode when the last reference closes.

What happens during a wipe-and-reseed against a running dev server:

1. The dev server holds an open fd to **inode A** (the original `posts.db`).
2. `rm posts.db` unlinks the name from the directory. Inode A persists,
   reachable only through the server's fd.
3. `tsx scripts/init-db.ts` opens `posts.db` — the OS creates a fresh
   **inode B** because the name is unbound.
4. The seed script writes images + posts to inode B.
5. The dev server keeps writing to inode A through its still-valid fd.
6. The two never sync. They're separate files at "the same path."

Symptom: seed reports success, server reports success, browser shows stale
or empty data, no error appears anywhere.

### Fix

Restart the dev server (Ctrl-C in the terminal running `npm run dev`, then
`npm run dev` again). Killing the process drops the last reference to inode
A, the OS frees it, and the next start opens inode B.

### Broader pattern

Same principle applies to any file a long-running process has open: log
files, config files, SQLite databases, asset bundles. It's why `logrotate`
has `copytruncate` mode (rewrites the inode in place rather than swapping
it) and why most daemons accept `SIGHUP` to re-open their files. If you
must replace a file under a running process, plan to restart it.
