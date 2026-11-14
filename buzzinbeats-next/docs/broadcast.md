# Broadcast

Broadcast is isolated under `/dashboard/broadcast`, `/api/broadcast/*`, `src/lib/broadcast`, and `broadcast_*` database tables. It reuses authentication and the dashboard shell. It does not change existing page, product, store, payment, or social-profile workflows.

## Local preview

From `C:\GitHub\buzzinbeats\buzzinbeats-next`:

```powershell
npm run dev
```

Open `http://localhost:3000/dashboard/broadcast` and sign in normally. A production preview can also be started with `npm run build` then `npm start`. Do not run two servers on the same port. Local previews use the database and private R2 bucket configured in `.env.local`; they are not an offline database copy.

For the separate local worker:

```powershell
$env:FFMPEG_PATH = 'C:\ffmpeg\bin\ffmpeg.exe'
$env:FFPROBE_PATH = 'C:\ffmpeg\bin\ffprobe.exe'
node scripts/broadcast-worker.mjs
```

The worker starts only when its encryption key, database connection, FFmpeg and FFprobe are available. Only one worker can hold its database lock at a time. The UI enables Publish only while its heartbeat is recent. Closing the browser does not cancel a queued post. Stopping the worker leaves the queue persisted for its next start.

## Configuration

Reuse existing `SUPABASE_DB_URL`, Supabase auth keys, `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and `R2_PRIVATE_BUCKET`.

New server-only variables:

| Variable | Purpose |
| --- | --- |
| `BROADCAST_TOKEN_KEY` | 32 random bytes encoded as base64. Same key on web and worker; keep stable and back it up securely. |
| `BROADCAST_R2_BUCKET` | Optional dedicated private bucket; defaults to the existing private bucket with a separate `broadcast/` prefix. |
| `BROADCAST_DB_CA` | Optional PEM CA override. A bundled Supabase public CA enables verified TLS by default. |
| `BROADCAST_GOOGLE_CLIENT_ID` / `BROADCAST_GOOGLE_CLIENT_SECRET` | Google **web application** OAuth credentials. |
| `BROADCAST_META_APP_ID` / `BROADCAST_META_APP_SECRET` | Meta application credentials. |
| `BROADCAST_META_API_VERSION` | Defaults to `v26.0`. Update after checking Meta compatibility. |
| `BROADCAST_ENABLED` | Set `false` to stop new Broadcast API actions and prevent worker startup. |
| `FFMPEG_PATH` / `FFPROBE_PATH` | Optional executable paths; otherwise resolved from PATH. |

`NEXT_PUBLIC_SITE_URL` determines OAuth callbacks. Use `http://localhost:3000` locally and the actual website origin in production. Keep secrets outside `NEXT_PUBLIC_*` variables.

Register these exact callback URLs with the respective provider:

```text
http://localhost:3000/api/broadcast/oauth/youtube/callback
http://localhost:3000/api/broadcast/oauth/facebook/callback
http://localhost:3000/api/broadcast/oauth/instagram/callback
```

Facebook Login is used for both Meta destinations. Instagram requires an eligible professional account linked to an authorized Facebook Page. Facebook publishes to Pages. Google needs the YouTube Data API enabled. Provider verification/app review and permissions may be required before arbitrary customers can connect; unverified YouTube projects may restrict uploads to private visibility. Each browser user must authorize their own accounts. Desktop Taskbot OAuth files and installed-app callbacks are not interchangeable with web OAuth apps.

Tokens are AES-256-GCM encrypted in a private, unexposed schema. OAuth state is one-time, hashed, owner-bound and expires after ten minutes. Google uses PKCE and offline authorization. Credentials are never included in the browser state API.

## Database and storage setup

Migration: `supabase/migrations/20261108072238_broadcast_library.sql` (created with the Supabase CLI).

For a new environment:

```text
node scripts/broadcast-setup.mjs --apply --cors
```

This applies the additive schema only if it is absent, creates a local encryption key if absent, verifies table security, and merges the Broadcast CORS rule into the private bucket. It does not replace unrelated CORS rules. When the plan table is empty, the migration initializes the existing Starter/Growth/Pro fallback prices and page limits and adds storage allowances. Existing populated plans are preserved. Custom plans receive 0 MB until configured.

Initial allowances use decimal units: Starter 500 MB, Growth 1,000 MB, Pro 5,000 MB. An existing Premium plan receives 1,000 MB. Admin → Subscription Settings → Broadcast Storage edits each allowance. Pricing cards and account subscription pages read these values. Promotional/bypass accounts use the configured Pro allowance. Expired subscriptions do not gain new upload access. Downgrades preserve files and apply the new allowance to subsequent uploads.

Uploads reserve their declared size under a per-user database transaction lock. Upload parts are signed for their expected content length. R2 part sizes and completed object size are verified before the media becomes ready. Originals and saved thumbnails count toward quota; the client cannot change usage records directly. Same-file reselection resumes uploaded parts for 24 hours.

When full, only oldest ready videos whose jobs all succeeded are eligible for replacement. Any draft reference protects a video. The user sees exact filenames/sizes and accepts replacement before deletion; the server recomputes the list under the owner lock. Uploads that cannot fit even after eligible replacement are blocked. A failed new upload cannot restore videos the user explicitly accepted replacing. Existing social posts and their history are preserved when originals are removed.

The worker aborts abandoned multipart uploads, removes deleting objects, and cleans terminal-job temporary variants after 24 hours. Run it regularly even when there are no new posts. For long-term operation, configure a bucket lifecycle rule for incomplete multipart uploads as a fallback. Temporary variants are module-specific and separate from user quota; one worker processes one job at a time. Ensure sufficient disk space for a 5 GB source plus the converted video. The Docker composition uses a disk-backed volume, not a RAM filesystem.

## Publishing behavior

Each video/account pair has a separate job. Jobs snapshot metadata, visibility and thumbnail selections; retry does not repost successful destinations. Saved sessions/checkpoints let YouTube and Facebook uploads resume and let Instagram processing containers be reused. Transient failures receive bounded backoff. Token/permission failures request reconnecting.

Instagram inspection checks codec, pixel format, frame rate, dimensions, bitrate and size. The worker generates H.264/AAC MP4 when needed, targeting up to 8 Mbps and adjusting for duration/file size. It preserves aspect ratio and the original. It does not silently trim or crop videos. Unsupported duration is reported for that destination. Uploaded images are decoded and converted before use as covers. Video and image demuxers/protocols are restricted to prevent playlist-based network fetches.

Uncertain publishing responses become **Needs attention**, with an explanation to check the actual platform. They are intentionally not blindly retried, to reduce duplicate posts. YouTube processing and Facebook video readiness are polled before success. Instagram is published only after its container finishes processing. A successful upload is not assumed to mean the platform accepted processing.

## Checks

```text
node --test scripts/test-broadcast.mjs
node scripts/test-broadcast-database.mjs
node scripts/broadcast-worker.mjs --check
npx tsc --noEmit
npm run build
```

Database tests roll back their fixtures. The optional `test-broadcast-upload.mjs` test uses a temporary authenticated QA user and a synthetic local video, exercises the real R2 upload/draft/preview/delete flow, and cleans up the account and files; it sends no email or social posts. `test-broadcast-video.mjs` checks real FFmpeg output against the Instagram profile. These tests require the synthetic `.next/broadcast-test-high-bitrate.mp4` fixture and configured FFmpeg paths.

Docker worker option (not deployed automatically):

```text
docker compose -f compose.broadcast.yml up -d --build
```

Supply worker secrets through an ignored `.env.broadcast`. Keep the same `BROADCAST_TOKEN_KEY` as the web app. No worker needs a public inbound port.
