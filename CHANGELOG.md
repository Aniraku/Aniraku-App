`ANIRAKU / RELEASE SIGNAL`

# Changelog

This is the public record of meaningful native Android releases. For the currently installable build, open [GitHub Releases](https://github.com/Aniraku/Aniraku-App/releases/latest).

## v5.9.7 (V5.9.7) — cleaner player chrome, site rebuilt

`PLAYER / WEB`

### Changed
- **Watch screen de-slopped** (contributed by **@jhondrheydacudao**, PR #2): every decorative dark backdrop is gone from the player — control chrome, scrub HUDs, toasts, embed frame, loading poster and the panel backdrop now float directly on the picture. The Android-only SurfaceView tints stay exactly where the platform needs them, so playback still never renders black.
- **Overlay text stays legible without the boxes**: the scrub HUD, timeline preview, status toast, Up-Next card, locked pill, Resume button, loading copy, and the 2X badge carry a soft text shadow now, so white text survives bright scenes instead of vanishing.
- **Website rebuilt as a live download hub**: the GitHub Pages site (`aniraku.github.io/Aniraku-App/`) ships a single-page NDot-type download page with the live release console (version + ABI picker), a real-capture showcase, release archive, support, docs and FAQ. `site/releases.json` regenerates on every release, and Pages refreshes after each successful build.

### Note
- Installs directly over v5.9.6 — same signing key, no uninstall needed. No data changes, no new permissions. Includes all v5.9.6 fixes (touch-seek, no black lines) and v5.9.5's community placement.

## v5.9.6 (V5.9.6) — touch-seek fixed, black overlay lines gone

`FIX / PLAYER`

### Fixed
- **Touch-seek no longer restarts the episode at 0:00**: scrubbing far ahead — seek bar or swipe — sometimes hit a streaming hiccup while the new position buffered. The player's recovery path (segment-pool demotion, proxy retry, variant refresh, server failover) remounted playback without remembering where you scrubbed to, so the episode restarted from the opening. Every recovery path now preserves the intended position and lands back on your target. The ±10s buttons and the Resume pill feed the same protection.
- **Tap-to-seek lands where you tap**: tapping the timeline without dragging used to seek to a stale drag position (effectively nowhere). The release point is now authoritative, and the time label follows your finger through buffering instead of freezing on the pre-seek time.
- **Black lines across the video removed**: the player's top/bottom edge scrims were stacked solid translucent bands whose hard edges cut visible stripes across the picture whenever controls were showing. They're gone from both the native and embed players; a single light uniform dim remains behind the controls so white text stays readable on bright scenes.

### Server
- **Verify-email rate limiting is now database-backed**: the public verify-email endpoint caps at 60 checks/min/IP across *all* function instances via an atomic Supabase counter (the old in-memory map reset whenever the platform scaled to a new instance). The database layer fails open, so availability never depends on it. No app change needed for this one.

### Note
- Installs directly over v5.9.5 — same signing key, no uninstall needed. No data changes, no new permissions. Includes all v5.9.5 features (Discord/Telegram on Home and Profile) and everything from v5.9.4.

## v5.9.5 (V5.9.5) — Discord and Telegram where everyone can see them

`COMMUNITY / VISIBILITY`

### Added
- **Community button in the Home header** — always visible, signed in or guest. Opens the themed Discord/Telegram sheet.
- **Community section on Home** — a quiet two-card block under Continue Watching with Discord (chat and support) and Telegram (release updates).
- **Profile entry points** — guests get an inline Discord · Telegram line; signed-in profiles get a Community row beside Support.
- Settings and the Support screen keep their existing Discord/Telegram rows.

### Note
- No popups, banners or launch interruptions were added. This is a placement-only release on top of v5.9.4.

## v5.9.4 (V5.9.4) — community channels, private avatars, player and push upgrades

`FEATURE / PRIVACY / PERFORMANCE`

### Added
- **Official community channels**: Discord (`discord.com/invite/kFajq9R9Ft`) and Telegram updates (`t.me/aniraku_updates`) now live in Settings and the Support screen, matching the website.
- **USDT support route**: the retired Binance Pay QR/UID is replaced by **USDT on BNB Smart Chain (BEP20)** at the same address the website publishes, alongside Patreon.
- **Private avatar uploads**: pick a photo, crop square, compress to a 512px JPEG, and upload to a private Supabase bucket. Only the signed-in account can read it (owner-only RLS + signed URLs), it syncs to that account's devices, and the 2 MB bucket cap protects free-tier storage. Choosing a public preset retires the upload.
- **Per-episode download action**: each episode row now opens the quality/size sheet directly in the player, with separate-audio rows labelled.
- **Sign-up hardening**: confirm-password field, live strength meter, 8+ character gate, reserved usernames, friendly rate-limit/weak-password copy, a resend cooldown that survives app restarts, and a real “this email already has an account” path. The password is kept in memory after sign-up so the automatic sign-in actually works once the confirmation link is tapped.
- **Change password from Settings** for signed-in accounts (same strength rules and confirmation field).

### Fixed
- **Player gestures**: horizontal drag now scrubs with a live target HUD (it previously cancelled into a no-op), gesture zones use the real player width instead of the window, and a volume swipe unmutes playback.
- **Unverified sign-in**: an unconfirmed account now lands on a step-by-step verification checklist (inbox, Spam/Junk, Promotions/Updates, resend, “I’ve confirmed”) instead of a generic error.
- **Push precision**: episode pushes deep-link to `/watch/{id}?ep={n}` (including cold start), inbox rows navigate to the episode, foreground pushes refresh the inbox, and sign-out removes only this device’s token instead of every device’s.
- **AniList payloads**: discovery/search/recommendation/relation queries now request only the fields their UI paints, and the response cache is bounded.

### Changed
- Android notification channel registered with high importance, sound and vibration; Settings shows a device-permission row with an enable action.
- **Unverified-account housekeeping**: all 610 stale unverified signups were purged (they held only a profile and auth identity; zero activity), and a daily pg_cron job now deletes accounts that remain unconfirmed after 24 hours. Verified users are never touched.
- Same-major dependencies updated (Supabase 2.120, React Query 5.108, tRPC 11.36, axios 1.22, hls.js 1.7.5, zod 4.6, react-native-video 6.20). Expo stays on the proven SDK 54 legacy-architecture line.

## v5.9.3 (V5.9.3) — download 502 fixed, FlixCloud as HLS, fewer launch popups

`FIX / POPUP-REDUCTION`

### Fixed
- **Downloads stop failing with `Source returned 502`**: the download builder no longer unwraps backend `?url=…&headers=…` / `?k=…` playlist links and re-wraps them with app headers. Provider identity (Referer/Origin/Cookie) rides inside the backend-issued URL; stripping it made the backend emit segment URLs without it, and picky CDNs answered `error code: 502`. Playlists are fetched exactly as issued, relative URIs still resolve against the real CDN base, and single-rendition HLS fallbacks keep the issued URL too.
- **FlixCloud is treated like every other provider**: the hardcoded unsupported filter is gone, so its HLS servers appear beside anikoto/animex/anv and download normally instead of being classified as embed-only.

### Changed
- **Fewer launch interruptions**: removed the 3-slide first-run onboarding and the timed Patreon support modal — new users see only the legal consent gate, and Support stays reachable from Settings. The update prompt is now a slim non-blocking banner (full check/install remains in Settings), and announcements are a compact banner dismissed once per announcement id (persisted) instead of a full-screen modal on every app open.

## v5.9.2.0 (V5.9.2) — token-link playback, downloads and subtitles restored

`CURRENT / COMPATIBILITY FIX / INSTALLS OVER v5.8.0–v5.9.1.0`

### Fixed
- **Playback against the tokenized proxy**: the backend now mints relative `/api/v1/proxy?k=…` links and strips provider headers from `/servers` and `/stream`. The app roots every relative backend link at `api.aniraku.tech` before ExoPlayer, HLS quality parsing, subtitle fetches, or download requests see it — playback no longer hands the player a relative URL.
- **Downloads work again**: the download builder requires an absolute `https://` playlist, so token links failed before the job started. Token links are now absolute at the API boundary; new HLS bundles download and existing saved bundles open.
- **Subtitles load without provider Referer/UA**: subtitle URLs are proxy-wrapped by the app, and the backend proxy supplies the browser identity now that the API no longer returns provider headers. Relative subtitle links are rooted at the API host too.
- **Saved DUB episodes open offline**: the Downloads hub now passes the saved language, and the watch screen falls back to the other saved track for the same episode instead of mounting nothing.

### Announcement
- Release announcement updated for the token-link migration, subtitle wrapping, restored downloads, and offline DUB playback.

## v5.9.1.0 (V5.9.1) — RE hardening, honest refusals, auth-sunset notice

`CURRENT / HARDENING + FIX / INSTALLS OVER v5.8.0–v5.9.0.0`

### Security
- **Release builds are R8-obfuscated** (`enableProguardInReleaseBuilds`): the release DEX no longer carries readable class/method names for the streaming pipeline (provider rotation, download orchestration, proxy headers) — jadx-style tooling hits renamed symbols. Hermes already ships the JS layer as bytecode, not source. Keep rules (`scripts/patch-hardening.sh`, wired into CI after prebuild) preserve only reflection-resolved surfaces: the two custom expo modules, expo-modules-core, react-native-video, OkHttp.
- **Packaging-gate audit** (blind-llm-agents lint): flagged literals assessed one by one — all UI copy and public domain lists; no secrets, no license gates. Documented rather than obfuscated: encrypting user-facing strings would break the app.

### Fixed
- **fMP4 edge: `#EXT-X-MAP` with `BYTERANGE`** is now refused honestly — the native fetcher downloads ranged init segments whole, which would have baked an invalid bundle and passed the old byte-range check.
- Stale comments and the threat-model posture note updated (audio-source.m3u8 staging; the server-side verify-email probe documented as dormant-until-configured).

### Announcement
- **Auth sunset notice**: builds older than v5.8.0 lose sign-in as the old auth path is retired. Accounts are NOT affected — nothing is deleted; update the app and sign back in.

## v5.9.0.0 (Beta) — Downloads rebuilt, App Links, kinder signup

`BETA / FEATURE + FIX RELEASE / INSTALLS OVER v5.8.0–v5.8.10.2`

### Fixed
- **Saved episodes now play with Wi-Fi or mobile data ON**: a Downloads-hub launch mounted the offline bundle, then the server-discovery effect re-ran the moment the episode/anime queries resolved (network!) and wiped the just-mounted copy — offline playback only "worked" in airplane mode because the queries never resolved there. The offline launch path no longer clears mounted state, so the saved copy survives query resolution.
- **Share opens the app, not a dead page**: the share button now fires the OS native share sheet directly (no in-app menu step) and publishes the website's real route — `aniraku.tech/info/{id}` replaced the retired `/anime/{id}` path that landed every recipient on the site's 404. Both share surfaces (detail screen + card long-press menu) updated.
- **Shared links open the app (Android App Links)**: the app claims `https://aniraku.tech/info/` and `/watch/` intent filters (plus legacy `/anime/`), and the website now serves `/.well-known/assetlinks.json` with the release signing cert's SHA-256 (extracted from the shipped v5.8.10.2 APK). Verified links open the app directly on installs; `/info/{id}`, `/info/{id}/{slug}` and `/watch/{id}/{slug}?ep=N` map onto the native screens through new alias routes.
- **Downloads on fMP4 providers**: the downloader refused ANY stream carrying `#EXT-X-MAP` ("This stream's format cannot be saved") while providers migrated to fMP4 — the likely field breaker behind "the download fixes aren't working". The bundle now downloads the init segment, rewrites the MAP URI to the local file, and verifies it. Byte-range and key/map rotation stay refused honestly.
- **Downloads keep sound on separate-audio providers**: YUI/settlar-class providers serve the audio track as its own playlist; a video-only save was silent. The variant's AUDIO group is now detected (master `#EXT-X-MEDIA` parsing), the audio playlist downloads alongside (shared 4-worker pool), and the bundle assembles a small offline master grouping video + audio. An unusable audio track fails the job honestly instead of saving a silent episode.
- **Quality selection keeps audio**: on masters with a separate audio group, picking a quality used to mount the bare variant URL — silent playback. Variant rows now mount the master and pin the rendition through ExoPlayer's resolution selection (`selectedVideoTrack`), applying live when the master is already mounted; the pin resets on every episode/provider/retry/offline remount. Masters without audio groups keep the proven URL-swap.
- **Downloads stop on cancel**: the native service now cancels its in-flight HTTP calls on cancel and never starts a retry for a cancelled job — cancel previously waited out the current segment and up to two retries.
- **Downloads don't look frozen**: the native service reports progress per ~256 KB chunk (the code comment promised this; the code only reported per segment) — the notification and the JS stall watchdog stay fed on slow proxied segments.
- **Sign-up blocks dead mailboxes**: the verify-email edge function gained a mailbox-level `deliverable` answer (provider adapters for mailboxlayer / emailable / zerobounce, activated via `EMAIL_VERIFIER` + key Supabase secrets; `null` = unknown when unconfigured or catch-all). The sign-up form blocks submit on a confirmed missing mailbox — no more burning Supabase confirmation emails on `XXXXX212@gmail.com`.
- **Watch page SUB/DUB chips show SERVER counts**: the chips displayed per-language EPISODE totals (internal fetch-skip bookkeeping) next to the server picker; they now show how many servers each language offers for the current episode ("SUB · 4", "…" while loading).
- **Oversized controls on large system fonts**: global `maxFontSizeMultiplier` caps OS font scaling at 135%, and the player's fixed chrome (time labels, speed/server sheets, skip buttons, title, SUB/DUB chips) opts out entirely — a large Android display font no longer blows the player layout apart.
- **Terms checkbox is actually tappable**: the acceptance box was a 20×20 target with no hit slop beside 11px text — nearly impossible to hit reliably. The whole row is now one 44px-minimum tappable control (press highlight included), the box border turns red when checked, and the Terms link still opens the legal page without toggling.
- **"Is this email correct?" gate before signup**: submitting the sign-up form no longer creates the account immediately — a themed in-app dialog (red-marked kicker, the exact address in a highlighted mono box, and a red-ruled warning that a wrong address means no mail and no sign-in) shows before anything is sent. "CORRECT — SEND IT" proceeds; "LET ME FIX IT" returns to the form. All validations (email format, duplicate, terms, username) still run first, so the dialog only appears once the form is otherwise ready.
- **Home "Coming soon" lists anime that have NOT aired**: the rail queried bare `NOT_YET_RELEASED` sorted by popularity — years-out announcements floated to the top and titles that had just started airing slipped in on status lag. It now pins the NEXT broadcast season (site parity, including the Fall→Winter year wrap) sorted soonest-start-first, drops any title whose start date has already passed (`animeHasStarted`), and the View All link carries the same season + start-date window.

### Changed
- **Perf: the watch screen stops re-rendering itself 8×/s** — video progress ticks throttled to 1s (`progressUpdateInterval`), the Up-Next countdown ticks 1s instead of 250ms, and watch-history saves throttle to 60s (each save was 2-3 Supabase round trips + a full-table refetch + an AsyncStorage rewrite every 10 seconds of playback; completion saves still fire immediately at 90% and at episode end).
- **Perf: cold start sheds work** — the GitHub release check, announcements fetch, and AniList health probe defer behind `InteractionManager` (+10s for the probe), and the Home query ships a slim field fragment (no per-title description/trailer payload ×36 titles).
- **Perf: posters render cheap** — the catalog Top-Searches grid uses the optimized poster width like every other surface, and rail cards carry `recyclingKey` so recycled views stop re-decoding full-size art.

## v5.8.10.2 — Push-retry fix + code review hardening

`CURRENT / FIX / INSTALLS OVER v5.8.0–v5.8.10.1`

Automated scan (Perch) caught a real flaw in the episode-push relay: when Expo rejected a push batch or the request threw, the relay still stamped the notifications as pushed — a temporary delivery failure permanently dropped the episode push. Fixed, plus a sweep of the same silent-drop class.

### Fixed
- **Push relay stamps only delivered rows**: rows whose Expo push failed or threw stay unstamped and are retried on the next cron firing (bounded by the 24h relay window). Rows with no registered devices stamp (nothing to deliver — the inbox still shows them). Partial deliveries stamp: rejected tokens are stale registrations, and working devices must not be re-pushed.
- **Offline subtitle fetch retry**: a transient proxy/CDN blip no longer permanently drops a subtitle from an offline bundle — one retry per track before it's skipped.
- **CI release gate**: accepts 4-segment versions (5.8.10.1's build initially failed the tag check on the new version format).

## v5.8.10.1 — Live download state, website avatars, email verification API, release-moment push

## v5.8.10.1 — Live download state, website avatars, verified emails, release-moment push

`CURRENT / FEATURE RELEASE / INSTALLS OVER v5.8.0–v5.8.10`

Four feature requests from the field, one build:

### Added
- **Live download state**: when a download for the episode you're watching completes, the app tells you immediately ("EPISODE SAVED — tap the download icon to watch offline") and the rail icon turns green — no app restart or back-and-forth. The Downloads hub and episode badges already updated live.
- **Website avatars in the app**: Settings → AVATAR opens the themed picker with the full Aniraku avatar set (the same Supabase bucket the website uses) — pick once, same avatar on web and app.
- **Public email-verification API**: `POST /functions/v1/verify-email` answers valid (syntax + MX records), exists (already registered on Aniraku), and typo suggestions — the sign-up page now checks your email as you type and blocks duplicates before submit.
- **Release-moment push**: check-new-episodes runs server-side every 5 minutes (pg_cron + Vault-stored secret) — the push fires the moment an episode releases, without waiting for an app open.

## v5.8.10 — Offline playback plays offline

## v5.8.10 — Offline playback plays offline

`CURRENT / FIX / INSTALLS OVER v5.8.0–v5.8.9`

Field report: downloads complete, but opening the episode from the Downloads hub started the ONLINE flow (server discovery, stream fetch) instead of playing the saved copy. The saved copy was only mounted when tapping the small green rail icon.

### Fixed
- **Downloads-hub play now plays the saved copy immediately**: the watch screen auto-mounts the offline bundle when launched from the hub's play button, and the online server-discovery/stream flow is skipped entirely for that launch — zero server calls, instant playback.
- The rail icon (green download button on the watch screen) keeps its exact behavior.

## v5.8.9 — THE download-refusal root cause + proxy-only subtitles

## v5.8.9 — THE download-refusal root cause + proxy-only subtitles

`CURRENT / ROOT-CAUSE FIX / INSTALLS OVER v5.8.0–v5.8.8`

The one gate that turned every download away since v5.8.0, found: `buildDownloadRequest` tested `isHls` with a regex requiring `.m3u8` at the END of the URL — but backend-wrapped and tokenized playlist URLs carry `.m3u8` mid-path with `&headers=&al=` trailing params, so **isHls was false for every download row** and the request fell into the progressive branch, which refuses HLS sources. "Same to same" on every version, every provider, every transport fix — the gate turned them all away at the door.

### Fixed
- **The download-refusal root cause**: an explicitly resolved variantUrl is trusted as a media playlist by construction (the sheet builds it from a parsed master); non-explicit URLs are tested for `.m3u8` anywhere (after unwrapping), plus the hls/mpegurl type labels.
- **Subtitles are proxy-only** like every other remote byte: the streaming subtitle fetch's direct fallback is removed; downloads' subtitle fetch was already proxy-only with the browser identity.

## v5.8.8 — ROOT CAUSE #2: the proxy-of-proxy stub-segment bug

## v5.8.8 — ROOT CAUSE #2: the proxy-of-proxy stub-segment bug

`CURRENT / ROOT-CAUSE FIX / INSTALLS OVER v5.8.0–v5.8.7`

The "completed" 156 KB bundles are now fully explained: this provider's playlist wraps **every segment URL through the Aniraku proxy already** — and the native downloader wrapped them a **second time**. The backend rejects proxy-of-proxy targets with a **200 + tiny error body**, so all 236 "segments" downloaded as ~660-byte error payloads, the bundle "completed" at 156 KB, and even passed the integrity gate (the files existed). The downloader now fetches already-proxied segment URLs **as-is**, and a stub-data gate refuses any bundle that is implausibly small against its estimate — this class of bug can never silently ship again.

### Fixed
- **Proxy-of-proxy segment downloads**: backend-wrapped segment URLs are fetched as-is (they carry their own upstream headers); raw CDN URLs still get wrapped with the provider headers. Verified live: the exact segment URL returns 3.4 MB of `video/mp2t` when fetched as-is.
- **Stub-data gate**: a completed bundle under 1% of its byte estimate is refused with a clear message instead of being saved as garbage.

## v5.8.7 — Parallel segment downloads + live progress

## v5.8.7 — Parallel segment downloads + live progress

`CURRENT / PERF / INSTALLS OVER v5.8.0–v5.8.6`

The native downloader was sequential: one segment at a time with a 120ms sleep between each, and the progress bar only moved after a whole segment completed (~15s per proxied segment) — downloads looked frozen and took 4× longer than the website. Now the native pipeline downloads **4 segments concurrently** (the website's own concurrency) and reports progress as bytes land.

### Changed
- **4 parallel segment workers**: the segment list drains through a 4-thread pool — downloads finish ~4× faster and the progress notification moves continuously.
- **Byte-accurate progress**: the notification reports cumulative downloaded bytes per completed segment against the estimate — no more frozen bars.
- **Integrity gate kept**: every segment file is verified on disk after the workers finish; any gap fails the job honestly.

## v5.8.6 — Downloads fixed for MOMO/NICO/KAKI-class providers

## v5.8.6 — Downloads fixed for MOMO/NICO/KAKI-class providers

`CURRENT / HOTFIX / INSTALLS OVER v5.8.0–v5.8.5`

Two device-reported failures from the v5.8.4/5.8.5 builds, both fixed with the website's own download approach:

### Fixed
- **Progressive downloads died with "The source sent an empty response."**: the proxy transfer used web-style response streaming (`response.body.getReader()`), which React Native's fetch does not support — `body` is always null on device. The transfer now downloads through the proxy with the **native resumable downloader** (the same one that powers the progress bar), so bytes land natively with live progress.
- **"Direct progressive source is required" on MOMO/KAKI-class providers**: providers whose playlist had no parsed renditions were refused at download time. The download press now **resolves variants at press time** — fetches the playlist through the proxy and builds quality rows from it (multi-rendition, single-rendition, and direct media playlists) — exactly what the website's downloader accepts. The size estimates for these rows work too (real sizes were already visible on NICO).

## v5.8.5 — Downloads ride the same HTTP stack as playback

## v5.8.5 — Downloads ride the same HTTP stack as playback

`CURRENT / ROOT-CAUSE FIX / INSTALLS OVER v5.8.0–v5.8.4`

The download service was the ONLY network path in the app not using the playback HTTP stack: it used `HttpURLConnection`, whose TLS/HTTP fingerprint Cloudflare challenges — while the playback client (OkHttp) passes. That is why playback worked on your device while every download, on every server, failed with 403 — regardless of headers, proxies, or releases.

### Fixed
- **The download service now uses the shared OkHttpClient** — the same TLS/HTTP2 fingerprint as the streaming path that provably works on device. Segments, keys, and playlists all ride it (through the Aniraku proxy, per the proxy-only policy).
- **Stage-tagged download errors**: failures now read `[PLAYLIST] …`, `[SEGMENTS] …`, `[TRANSFER] …`, `[SOURCE] …` — a screenshot pinpoints the exact stage.
- Transfer assembly is Hermes-safe (no Blob).

## v5.8.4 — Offline subtitles hardened through the proxy gate

## v5.8.4 — Offline subtitles hardened through the proxy gate

`CURRENT / HOTFIX / INSTALLS OVER v5.8.0–v5.8.3`

Offline downloads carry the episode's subtitle tracks beside the video — but the subtitle fetch rode the Aniraku proxy **without the browser identity headers**, and the backend gate 403s header-less requests. Failed fetches were silently skipped, so some offline bundles saved without subtitles. Every subtitle fetch now carries the same identity as every other proxy hop.

### Fixed
- **Offline subtitles could be silently skipped**: subtitle downloads through the proxy now send the browser UA + Aniraku referer, matching every other proxied byte in the app.

## v5.8.3 — Proxy-only playback and downloads

## v5.8.3 — Proxy-only playback and downloads

`CURRENT / OPERATOR POLICY / INSTALLS OVER v5.8.0–v5.8.2`

Operator decision: provider CDNs 403 direct device fetches (non-browser TLS fingerprints), so the app now rides the Aniraku proxy for every remote byte — the same policy the website has always used. No more direct attempts, watchdog churn, or 403 toasts on SORA-class providers.

### Changed
- **Proxy-only playback**: every remote source mounts through the Aniraku proxy (provider upstream headers travel in the proxy URL's `headers` param; the player presents the browser identity to api.aniraku.tech).
- **Proxy-only downloads — progressive MP4s**: bytes stream through the proxy into the destination file (no more `downloadFileAsync` 403s on SORA-class CDNs).
- **Proxy-only HLS downloads**: playlist, key, and every segment/key fetch in the native pipeline ride the proxy.
- **Proxy-only size estimates**: the download sheet's playlist estimates and HEAD probes ride the proxy — real sizes on picky CDNs.

### Why the direct path is gone
Direct device fetches were 403'd by the picky CDNs regardless of headers (TLS-fingerprint blocking) — verified against settlar-class and SORA-class hosts. Every direct attempt only wasted the 6-second startup watchdog and produced failed downloads. The proxy hop is the one path that works everywhere, and it is the website's own policy.

## v5.8.2 — Downloads for every HLS provider + email-verification relay

## v5.8.2 — Downloads for every HLS provider + email-verification relay

`CURRENT / HOTFIX / INSTALLS OVER v5.8.0–v5.8.1`

Two field reports fixed in one pass: HLS downloads were refused on providers without a multi-rendition master (the "direct progressive source is required" message), and sign-up email verification could dead-end when the confirmation link opened the website instead of the app.

### Fixed
- **HLS downloads refused**: the download gate required a "native" (progressive) source type for the HLS branch — an m3u8 source types as "hls", so every HLS download was refused before starting. The gate now keys off the URL/mime itself; dead sources stay refused.
- **Single-rendition + direct media playlists are downloadable**: providers whose master has one rendition (or serves a media playlist directly) expose the playlist itself to the downloader — the same input the website's downloader accepts.
- **Proxy fallback for downloads**: CDNs that block non-browser TLS fingerprints (the settlar class) fall back to the Aniraku proxy per segment/key — the website's direct→proxy ladder, now in the native pipeline.
- **Email verification relay**: aniraku.tech/auth/confirm verifies the confirmation token server-side and bounces back into the app via the deep link; the app also auto-detects a web-confirmed account when you return and signs you in.

## v5.8.1 — Hotfix: watch-screen episode list crash + diagnosable error screen

## v5.8.1 — Hotfix: watch-screen episode list crash + diagnosable error screen

`CURRENT / HOTFIX / INSTALLS OVER v5.8.0`

Fixes a crash reported minutes after the v5.8.0 release, and makes any future crash instantly diagnosable.

### Fixed
- **Watch screen crash** ("Text strings must be rendered within a <Text> component"): the episode selector rendered the episode number as a bare number inside a View — any episode-list open killed the screen. Now wrapped in Text.

### Added
- **Error screen DETAILS**: the "needs to restart" screen now exposes the full component stack behind a SHOW DETAILS toggle — a screenshot of it pinpoints any future crash to the exact component.

### Note
- v5.8.1 installs directly over v5.8.0 (same stable signing key — no uninstall needed).

## v5.8.0 — Offline downloads, push notifications, the playback-header fix

`CURRENT / STANDARD RELEASE / ANDROID 9+ / ARM64 + ARM32 + UNIVERSAL`

The largest gap-closer yet: real in-app offline downloads, new-episode push notifications, and a fix for the proxied-playback header contract that quietly degraded streaming behind the CDN gate.

### Added
- **Offline downloads (Android)**: per-quality in-app downloads on a native foreground-service pipeline — HLS bundles (AES-128 keys included) and progressive files, honest per-row size estimates, storage preflight, a Wi-Fi-only hold, integrity-verified bundles, and offline playback with the saved subtitles (`modules/aniraku-downloads/`, `components/download-sheet.tsx`, `app/downloads.tsx`).
- **Push notifications**: new-episode alerts for tracked anime, comment replies, and system announcements — Expo push relayed through the Supabase edge functions (`check-new-episodes`, `send-push`, `send-campaign`), with per-category settings and tokens cleaned up on sign-out and account deletion.
- **Parallel segment pool (beta)**: the player's native twin of the website's hlsPrefetch — ExoPlayer reads through a disk cache while upcoming segments prefetch 8-ahead / 3-in-flight. Off in production builds; enabled in preview builds via `EXPO_PUBLIC_SEGMENT_POOL=1` (`modules/aniraku-stream-pool/`, ADR-005).
- **Non-HLS quality menus**: quality chips built from the sources the provider actually returned and mounted directly, multi-quality download rows for progressive episodes, and codec-labeled HLS download rows.
- **18+ content locks**: first-run consent flow and an age gate for adult titles.

### Fixed
- **Proxied playback 403s**: every request to api.aniraku.tech — JSON API, manifests, subtitles, and every player-fetched segment — now carries the browser identity the CDN gate requires, while provider upstream headers (e.g. settlar's ani.pm referer) are preserved instead of clobbered. Verified live end-to-end on multiple providers.
- **Cache-defeating nonce**: app-made proxy URLs no longer append a unique cache-buster, so the proxy's edge cache answers repeat requests (repeat fetch ~3× faster).
- **Icons that rendered as "X"**: missing glyphs (history, bookmark, comment, dice, fire, logout) added or corrected.
- **Push token leaks**: tokens are unregistered on sign-out and deleted with the account.
- **Dead TMDB resolver removed**: episode metadata and thumbnails are merged server-side (AniZip + TMDB) in `/api/v1/anime/:id/episodes`; the client's legacy per-mount resolver call — which had been silently receiving the website's HTML instead of JSON — is gone, so episodes now load with one request instead of three.
- **INFO panel mislabeling**: progressive MP4 sources no longer show as "HLS"; the Source row states Proxied/Direct honestly.
- Removed dead template code (OAuth portal callback, tRPC remnants) and dead exports.

## v5.7.9 — App-styled popups, trending quick actions, gesture fixes

`STANDARD RELEASE / ANDROID 9+ / ARM64 + ARM32 + UNIVERSAL`

Replaces the stock Android dialogs with themed in-app sheets, adds a long-press quick-action overlay on Home trending, and fixes player-gesture edge cases.

### Changed
- **Themed pickers everywhere**: the save-to-list picker, the Saved-tab change-status picker, and the NSFW age-verification prompt in Settings now render as in-app "nothing"-styled bottom sheets (dark surface, mono kicker, red accents) instead of stock Android alert dialogs; tap the backdrop to dismiss (`components/choice-sheet.tsx`).
- **Home Trending quick actions**: long-press a trending card for a minimal themed overlay — Save to My List (opens the list picker; already-saved titles offer Remove) or Watch (resumes your progress, else episode 1).

### Fixed
- **Accidental double-tap seeks**: a gesture cancelled mid-touch (finger drifting sideways, or a 2x-hold drifting off) left a stale tap behind — the next tap could fire an unintended ±10s jump. The tap chain now resets on every cancelled gesture.
- **Episode grid stuck mid-swipe**: swiping episodes with the touch stolen (call, notification) could leave the grid parked off-center with no release to spring it back. A terminate handler now resets it.
- **Pre-load seeks**: double-tap seeking before the video's duration was known sought against a fake 999999s ceiling; those taps are now ignored until the video is ready.

### Housekeeping
- tsc clean; tests green; ESLint 0 errors / 69 warnings (at baseline).
- Android versionCode: 76.

## v5.7.8 — Save-time list picker (AniList/MAL-style)

`STANDARD RELEASE / ANDROID 9+ / ARM64 + ARM32 + UNIVERSAL`

Refines the v5.7.7 Saved-category picker into the AniList/MAL "add to list" flow.

### Changed
- **Pick the list as you save**: tapping Save on a title now asks which list it should go to — Watching, Plan to Watch, Completed, or Dropped — before adding it, instead of silently filing it under Plan to Watch. Works from the anime page, the Home hero, and the card menu. You can still change a saved title's list later by long-pressing its row (or tapping its status badge) in the Saved tab (`hooks/use-bookmarks.ts`).

### Housekeeping
- tsc clean; tests green; ESLint 0 errors / 69 warnings (at baseline).
- Android versionCode: 75.

## v5.7.7 — Saved categories + Support announcements & Binance Pay QR

`STANDARD RELEASE / ANDROID 9+ / ARM64 + ARM32 + UNIVERSAL`

A user-requested list-organization release, plus the announcement + donation work prepared as v5.7.6 (folded in here — v5.7.6 was never published).

### Added
- **Category-wise Saved statuses**: a status picker on the Saved list so each saved title can be set to Watching, Plan to Watch, Completed, or Dropped. Long-press a saved row — or tap its status badge in list or grid view — to choose a category. The choice persists to the `bookmarks.status` column and drives the existing Saved filter chips and badges (`lib/list-status.ts`, `hooks/use-bookmarks.ts`).
- **In-app announcement prompt**: a dismissible support dialog (`components/announcement-banner.tsx`) that fetches `site/announcements.json` from raw GitHub — independent of the streaming backend — so announcements can be posted and edited without a new Android release. Dismissal is session-only (in-memory), so the prompt returns on every app open, and nothing renders when offline.
- **Binance Pay QR code** on the Support screen (`app/support.tsx`), beside the existing UID + copy button, so donors can scan to pay in one step (original QR, Binance logo intact).
- **Website announcement system**: a dismissible top banner plus a News archive section, both driven by `site/announcements.json`; dismissal is session-scoped (`sessionStorage`).
- **Docs**: `README.md` and `SUPPORT.md` now carry the backend-limit donation appeal and the Binance Pay QR.

### Notes
- **MAL / AniList sync**: both run entirely through the Aniraku backend (`api.aniraku.tech/api/v1/sync/...`); there is no app-side MAL client. They error only when that backend is down or MAL isn't configured server-side — so the failure is a backend issue, not an app bug, and the Settings option stays.
- Single source of truth: edit `site/announcements.json` and push to update the website banner, the News section, and the in-app prompt — no rebuild required.
- Removed the orphaned, unreferenced `usdt-bep20-support-qr.png` assets.

### Housekeeping
- tsc clean; tests green; ESLint 0 errors / 69 warnings (at baseline).
- Android versionCode: 74.

## v5.7.5 — Watch History, Saved progress & import reconciliation

`STANDARD RELEASE / ANDROID 9+ / ARM64 + ARM32 + UNIVERSAL`

The sync-truth release: Watch History, Saved titles, and Export-Import now match the reconciling backend (which trims stale import rows and exports only episodes you actually watched).

### Fixed
- **Watch History ordering after imports.** History and Continue Watching now order by the row's watch `timestamp` instead of `updated_at`. Import backdates `timestamp` to the real watch window but stamps `updated_at` with import time, so a bulk import used to flood the top of History and Continue Watching with titles you never watched that day.
- **History no longer renders one row per episode.** The History tab and the Home Continue Watching rail show one row/card per title (the most recent watch) — an imported 148-episode title can no longer bury the entire list. Long-pressing a history row removes that title's whole episode history, and the confirm dialog says exactly that.
- **Import immediately refreshes History.** Running an Import now invalidates the watch-history cache, so History, resume rails, and Saved progress update the moment the import lands instead of waiting for a later refetch.
- **Saved episode totals actually render.** Saved rows and grid cards read the bookmark's `total_episodes` field (they previously read a field that never existed, so the `N EP` meta never showed).

### Added
- **Saved progress display.** Saved rows and grid cards now show real progress — `6/12 EP` — from distinct episodes ≥80% watched vs. the title's total (the same rule the automatic status advancement uses, so badge and progress can never disagree).
- **Trimmed count surfaced.** Import results now show the backend's reconciliation ("N stale episode rows trimmed"), so a fixing import visibly heals the account.
- **Docs updated** for the reconciling semantics: import syncs local progress exactly to the provider (stale imported rows trimmed, real watches untouched, existing ratings kept); export writes your current status and only the episodes you actually watched (Plan to Watch exports 0 episodes).

### Changed
- **App icon URL** now points at this repository's `assets/images/icon.png` on GitHub raw instead of Manus platform storage — the icon no longer depends on an external host.
- **Version**: 5.7.5 (Android versionCode 72).

### Housekeeping
- 255 tests green (8 new); tsc clean; ESLint 0 errors / 69 warnings (at baseline).

## v5.7.4 — Gesture controls + Saved list statuses

`CURRENT / STANDARD RELEASE / ANDROID 9+ / ARM64 + ARM32 + UNIVERSAL`

- **Player gestures overhauled** for consistency and stability: one tap window (300ms) now drives the controls toggle, follow-up-tap detection, and the tap-chain reset — double-taps can no longer race the toggle and come out as "controls flashed, no seek". One zone map for every gesture (the old 40% seek / 35% swipe split left a dead band where taps seek but swipes did nothing). Hold-for-2x survives normal finger wobble, can no longer get stuck at 2x, and no longer writes 2x into the saved speed preference when the app dies mid-hold. The gesture responder is created once (no handler swaps under the active touch = no jank), stale tap state resets on swipe/hold/terminate (the cause of accidental double/triple seeks), the HUD hide timer is tracked (no stuck or mid-gesture self-clearing HUDs), triple-tap center no longer double-toggles play/pause, brightness/volume swipes use a calmer mapping, and slow deliberate taps register again.
- **Saved titles now show their list status**: Watching / Plan to Watch / Completed / Paused / Dropped / Rewatching badges on every Saved row (list chip + grid pill), status filter chips with live counts, and a history-based fallback for legacy rows that predate the status column (Paused/Dropped stay explicit-only — never derived). New saves start as Plan to Watch and carry the episode total.
- **Watch events advance Saved statuses automatically** (Miruro parity): distinct episodes watched at ≥80% move Plan to Watch → Watching → Completed once the total is known; Paused/Dropped pass through untouched; imported statuses always win. Saved badges refresh live when a row changes.
- Fixed the list-status port rejecting stored `CURRENT` rows (canonical values now pass normalization first) — AniList-imported "Watching" rows could be silently mis-derived.
- 247 tests green (12 new); ESLint 0 errors / 69 warnings (below the 70 baseline).
- Bumps the Android versionCode to 71.

## v5.7.3 — Offline AniList mirror + keyless closed-app notifications

`CURRENT / STANDARD RELEASE / ANDROID 9+ / ARM64 + ARM32 + UNIVERSAL`

- Metadata now reads from **`graphql.aniraku.tech`, Aniraku's offline AniList mirror** — same database as AniList, no rate limits, verified field-identical against official for every query shape the app sends. The request governor relaxes from 2.1s spacing to 300ms; 429/`Retry-After` backoff stays as a safety net for endpoint overrides.
- **Closed-app episode reminders with ZERO keys**: upcoming airings for Notify Me + bookmarked titles become local Android scheduled notifications (`aniraku.airing.<id>.<ep>`, firing at airing + 2min) that fire while the app is fully closed — no FCM, no push service, no server, no credentials. The schedule re-tops on launch/foreground/6h/first-run permission/bell toggle, dedupes per episode against the live stream-verified monitor, and disarms cleanly (releasing dedupe keys) when permission, prefs, or titles go away.
- Search 2.0: infinite scroll via cursor pagination, filter + sort bottom sheet (genre/status/format/sort unified with Catalog), pull-to-refresh, helpful empty-state suggestions, shared memoized result rows.
- Library reimagined: History / Saved / Alerts share one `LibraryView` (search, sort, grid/list toggle) with per-row history delete and Home Continue-rail long-press delete; new **Downloads screen** with queue, byte-level progress, Wi-Fi-only and quota settings.
- Player: auto-play next episode (5s countdown, default off), subtitle timing offset, Fit/Crop aspect toggle, report-a-broken-source action.
- Schedule: full day navigation including a past-day archive, midnight rollover fix, per-title remind-me bells, SectionList rendering.
- Profile: inline display-name edit, sign-out, empty-stats encouragement state.
- Home & detail polish: My List quick-toggle on cards, genre summary, long-press quick actions, incremental comments, image optimization across rails/hero/poster, query staleTimes (Home 10min / detail 15min / episodes 10min) with no-refetch stampede on reconnect or foreground.
- **"More like this" restored**: recommendations used a root query field that no longer exists on official AniList either — rewritten against nested `Media.recommendations` and verified on both endpoints. Batched lookups now include `nextAiringEpisode` (release detection previously fell back to total episode count).
- Accessibility pass: labels/roles/switch semantics across search, home, detail, settings, and onboarding.
- Housekeeping: 794 lines of dead player code removed, unused `expo-video` dep + patch script removed, duplicate `package-lock.json` deleted (pnpm-only), ESLint config migrated to `eslint.config.mjs` (config load was crashing), CI validate job made blocking (`continue-on-error: false` + `needs: validate`), logout test un-skipped. 235 tests green; env-dependent suites skip cleanly without `EXPO_PUBLIC_*`.
- Bumps the Android versionCode to 70.

## v5.7.2 — Miruro library import/export parity

`CURRENT / STANDARD RELEASE / ANDROID 9+ / ARM64 + ARM32 + UNIVERSAL`

- Library transfer matches `~/Miruro` exactly: full `ImportResult/ExportResult` (`imported/already/episodes/scores/unmapped/limited/statuses/statuses_updated`), `describeImport/describeExport` with status breakdown (`Watching · Plan to Watch · Completed …`), 5-attempt export with `Retry-After` + backoff.
- Export runs in the background: paced chunk loop (~30 entries/min, 6s floor), rate-limit wait-and-retry instead of failing, progress inline, terminal `export_complete/export_failed` notification so Alerts fires even after leaving Settings.
- Settings gains the Miruro Library rows: per-provider inline `✓/⚠` result, amber export confirm (`preserving list status, watch progress and scores — already-matched titles skipped`), `Exporting… N titles so far (chunk k)` progress.
- New `lib/list-status.ts` (6-status model: `CURRENT/PLANNING/COMPLETED/PAUSED/DROPPED/REPEATING` + converters + `deriveStatusAfterWatch`); first-run import keeps prompting while `limited:true` so large libraries continue.
- Bumps the Android versionCode to 69.

## v5.7.1 — Saved list + embed overlay fixes

`CURRENT / STANDARD RELEASE / ANDROID 9+ / ARM64 + ARM32 + UNIVERSAL`

- Saved list fixed: `My List > Saved` read `anime_title/format` while bookmarks save `title/type/image` — every row fell back to "Anime / Anime". Now reads `title || anime_title`, `type || format`, `image || anime_image`.
- Embed overlay no longer an unbreakable wall: top bar + `YUTA · EMBEDDED STREAM` deck + scrims auto-hide after 3.5s like native chrome, tap EMBED pill to hide instantly, floating button to re-show. Bar containers use `box-none` so WebView controls receive touches.
- Black overlay without reason fixed: `OPENING EMBED PLAYER` veil now clears on error/HTTP error plus an 8s fallback (some embeds never fire `onLoadEnd`), and resets per URI.
- Bumps the Android versionCode to 68.

## v5.7.0 — Reliability, trust, and legal refresh

`CURRENT / STANDARD RELEASE / ANDROID 9+ / ARM64 + ARM32 + UNIVERSAL`

- Random fixed at the root: the pool exceeded AniList's 5,000-entry page-depth limit (300 × 50). Pages capped at 90, every request clamped, deep-pool failures auto-recover to safe front pages with a friendly message instead of the raw API error.
- Home rails restored: the "Just finished" filter used an invalid `FINISHED_AIRING` status that failed the whole batched request — Ongoing, Top Movies, and Just Finished all blanked together. Now `FINISHED`, verified live; rails also show shimmer placeholders while loading.
- Search hardened for deep links: sort/status/format params are allowlisted, so stale or crafted links degrade to default browse instead of erroring the screen.
- Malformed anime/episode/watch links no longer hang on infinite loaders or render "EPISODE NaN" — invalid routes show an error with a go-back action (new `lib/route-params` + tests).
- Avatars self-heal: poisoned cache entries are evicted on decode failure, and the remote image renders while the file cache catches up. Storage URLs verified healthy (HTTP 200).
- NSFW toggle gated behind a one-time 18+ affirmation; disabling stays instant.
- Account deletion hardened: the edge function skips missing tables instead of bricking deletion forever, the deploy artifact is resynced, and local watch caches clear on delete.
- Comments fixed: guest like/reply buttons route to sign-in instead of dying silently, deletes ask first, malformed timestamps no longer render "NaND".
- Schedule shows an empty state when the 7-day window has no airings.
- Legal refresh: full §512 DMCA procedure (agent, takedown elements, counter-notice, repeat-infringer, misrepresentation), expanded Privacy Notice and Terms of Use, unified contacts, matching in-app legal screen, MIT licensing attribution aligned.

## v5.6.9 — Rate-limit optimization: AniList 30 req/min cap

`CURRENT / STANDARD RELEASE / ANDROID 9+ / ARM64 + ARM32 + UNIVERSAL`

- AniList is temporarily rate-limited to 30 req/min (down from 90). The request governor retuned to 2.1s spacing (~28/min worst case) with a flat cooldown when the remaining budget runs low — fixes the 429 cascade that error-bannered the Random tab.
- Home now costs 2 AniList requests total: Trending/Popular/Upcoming plus ONE merged aliased request for Ongoing, Top Movies, and Just Finished. Top Movies loads with the hero instead of seconds later.
- "Top in {your genre}" replaced by a "Just finished" rail (FINISHED_AIRING, newest finale first). Removes the hidden genre hook that fired up to 30 parallel AniList requests on every Home mount.
- Notification checks batched: one aliased `id_in` AniList request per 50 bookmarks instead of one full-detail request per bookmark — a 30-bookmark library no longer burns a third of the minute's budget on a single foreground.
- Search commits when a word or sentence finishes (trailing space/punctuation commits fast, mid-word pauses wait, Enter is instant) instead of a flat 450ms debounce — fewer wasted queries under the cap.
- Random fixed: pool pages capped at 1–300 (inside the real catalog — page 500 overshot and returned empty pools), a thin pool retries once on known-good front pages before showing the error banner, and the startup prefetch now requests the exact pages and NSFW flag the tab uses (the old prefetch warmed a query key nothing read).
- Dead code removed: unused `getSubDubEpisodeCounts`, test-only single-page `getAiringSchedule`, and the `use-user-top-genre` hook.
- Bumps the Android versionCode to 66.

## v5.6.8 — Crash fix: startup prefetch guarded behind provider tree

`CURRENT / STANDARD RELEASE / ANDROID 9+ / ARM64 + ARM32 + UNIVERSAL`

- Fixed APPLICATION STATE crash on launch: `useStartupPrefetch` called `useQueryClient()` before `AppProviders` (QueryClientProvider) was mounted during the font loading phase. Prefetch is now guarded behind `fontsLoaded` — only fires after the provider tree renders.
- Bumps the Android versionCode to 65.

## v5.6.7 — Avatar file-cache, embed fix, duplicate UI cleanup, Random tab, speed

`CURRENT / STANDARD RELEASE / ANDROID 9+ / ARM64 + ARM32 + UNIVERSAL`

- AvatarImage rewritten to bypass expo-image/Coil entirely: bytes are fetched with the app's own fetch stack into the cache directory and rendered from `file://` via React Native's native Image. Avatar changes sync immediately (new URI → re-download → re-render). Initial-letter fallback tile always mounted underneath — never a blank box.
- Embed player fix: the "PREPARING VIDEO" placeholder was sharing the layout with the WebView (in-flow flex shell split the area), leaving a permanent panel that also stole touches. Shell is now `absoluteFill` so the WebView owns the full area; placeholder is hidden during embed playback.
- Duplicate SKIP INTRO/OUTRO buttons removed — only the single floating overlay button renders now.
- Duplicate EPISODE ACTIVITY heading removed — `AnimeComments` owns the heading, the redundant `DotLabel` in the watch page was dropped.
- Random tab registered with dice icon (Phosphor `DiceOne`). Random is truly random: `ID_DESC` sort across pages 1–500 (no popularity bias, no genre clustering).
- Schedule and Random compact AniList queries: dropped description, banner, trailer, duration, score, popularity, nextAiringEpisode, relations — 50% payload reduction (164KB → 82KB for 150-title pool, 27KB for 7-day schedule).
- Startup prefetch fires on mount: schedule + random pool are warm before the user taps either tab.
- Bumps the Android versionCode to 64.

## v5.6.6 — NSFW fix: flixcloud kept when it is the only backend server

`CURRENT / STANDARD RELEASE / ANDROID 9+ / ARM64 + ARM32 + UNIVERSAL`

- Root-caused with title 113417: the backend lists exactly one server (Yuta/flixcloud, embed) and the app filtered it as unsupported → empty → "no streaming" while the website played it (embed page verified HTTP 200 live).
- `getServers` still filters flixcloud when alternatives exist, but keeps it as a last resort when it is the ONLY thing the backend lists — the v5.6.5 embed-first path then mounts it immediately.
- Bumps the Android versionCode to 63.

## v5.6.5 — Gestures restored, NSFW embed-first, Random/Schedule batch, avatar fix

`CURRENT / STANDARD RELEASE / ANDROID 9+ / ARM64 + ARM32 + UNIVERSAL`

- Double/triple-tap seek restored and hardened: ±10s / −20s / +30s fire on touch-UP (never touch-DOWN), hold-to-keep-skipping works via a 350ms hold timer, fast triple-tap chains never eat the third jump, swipes can no longer trigger seeks.
- NSFW plays like the website: server discovery polls with backoff (2s → 5s → 10s) for cold backend scrapes, and embed-only catalogs mount the first embed immediately without refresh/rotation rounds — no longer gated on the metadata flag.
- Random rewritten: one batched AniList request deals a 150-title pool, picks are instant client-side shuffle-bag deals (no repeats, no per-pick loading, no blank screen).
- Schedule loads in one batched AniList round trip (two aliased pages, one throttle slot).
- AvatarImage rebuilt: fallback tile always mounted underneath (never blank), error state resets on URI change, expo-image caching like all other art.
- Watch episode grid is numbers-only; episode thumbnails now surface in History rows.
- Player scrims slimmed and lightened (0.22/0.10 bands), loading shade 0.52 → 0.32 — no more black veil over the picture.
- Bumps the Android versionCode to 62.

## v5.6.4 — Gesture rewrite: seek deferred to release, avatar & fullscreen fixes

`CURRENT / STANDARD RELEASE / ANDROID 9+ / ARM64 + ARM32 + UNIVERSAL`

- Gesture rewrite: seek actions (double-tap ±10s, triple-tap −20s/+30s) are now deferred to touch-UP instead of firing on touch-DOWN — eliminates accidental seek when taps meant to toggle controls.
- Two quick taps (<200ms each) both toggle controls, no seek. Only a tap-then-hold (singleTapFired) triggers seek on release.
- 150ms cooldown between any gesture action (seek or toggle) prevents rapid double-fires.
- Stale pending seeks canceled on new touch-down; `seekFiredRef` prevents duplicate seeks during hold.
- AvatarImage rewritten to use React Native's built-in Image (removes expo-image recyclingKey/contentFit/transition/cachePolicy).
- getServers now propagates network errors instead of silently catching; test updated to `rejects.toThrow()`.
- Controls backdrop: removed hard backgroundColor — only edge scrims remain for button readability.
- Controls conditionally rendered via `controlsRendered` state (unmounted when hidden to avoid blocking gesture touches).
- Fullscreen restored: `lockPlatformAsync` for Android with try-catch fallback to `lockAsync`; exit locks portrait before unlock.
- NSFW retry: first empty server attempt waits 1.2s and retries once.
- Bumps the Android versionCode to 61.

## v5.6.3 — Embed parity, backend-only providers & player fixes

`CURRENT / STANDARD RELEASE / ANDROID 9+ / ARM64 + ARM32 + UNIVERSAL`

- Embed player wears the same frame as the native inline player: scrimmed top bar (back / title / EMBED pill) and scrimmed bottom deck (provider line / fullscreen).
- Providers strictly backend-listed: no fixed fallback names anywhere; server picker only shows servers carrying sources or download links.
- Embed routing fix: embed page URLs can no longer leak into the native direct/proxy chain; NSFW embed-only responses mount immediately.
- Tap show/hide fixed (stale tap coordinate), fullscreen forces landscape on entry, chrome auto-hide restored.
- Schedule/Random faster: AniList throttle 2.1s → 0.9s, 5-min cache on both tabs.
- Read episodes never re-trigger outside notifications (episode-stable dedupe, immune to Sub→Sub&Dub flip).
- Avatars never render blank: new AvatarImage with error fallback, used in profile, grid, and comments.
- Ships three builds: `arm64`, `arm32`, and `universal` (universal contains all architectures).
- Bumps the Android versionCode to 60.

## v5.6.2 — Player gestures, downloads & playback honesty

`CURRENT / STANDARD RELEASE / ANDROID 9+ / ARM64 + ARM32 + UNIVERSAL`

- Player gestures rewritten as a zoned state machine: outer-left swipe = brightness, outer-right swipe = volume, center hold = 2x, double/triple-tap = seek (−10s/+10s, −20s/+30s), center taps = play/pause. Gestures can no longer fire together.
- Downloads match the backend: quality picker (1080p/720p/…) when offered, direct open otherwise; external pages open in the browser behind a "You're leaving Aniraku" confirmation; SUB/DUB lists separate.
- NSFW embed fallback: embed-only titles no longer die at server discovery — the embed mounts inline in the WebView.
- Removed auto-next and auto-skip: a persistent UP NEXT card near the finish line waits for manual PLAY NOW or dismiss. Manual Skip Intro/Outro unchanged.
- Notification bell opens an in-app bottom sheet (unread/all, mark-read) instead of the profile page.
- VIEW ALL / See all open filtered search (Trending, Ongoing, Popular, Top Movies, Top in genre, Coming Soon).
- Ships three builds: `arm64`, `arm32`, and `universal` (universal contains all architectures).
- Bumps the Android versionCode to 59.

## v5.6.0 — Anilab successor: animated UI, GOATED player, onboarding

`CURRENT / STANDARD RELEASE / ANDROID 9+ / ARM64 + ARM32 + UNIVERSAL`

- Animated skeleton loading: pulse animation on all loading states (hero, cards, rails, episodes) — no more static gray blocks.
- GOATED video player: animated controls overlay with smooth fade/slide, brightness/volume gesture sliders with spring animation, animated double-tap seek ripples, fast-forward badge with spring transition, loading spinner.
- Haptic feedback on every key interaction: episode select, server switch, language toggle, play/pause, seek, hero card press, trending card press.
- Episode grid thumbnails: each episode button now shows its thumbnail image with a dark overlay when available.
- First-run onboarding: 3-page intro flow (Watch freely, Track everything, Make it yours) with dot indicators and skip option.
- Personality empty states: contextual empty states for search, episodes, library, history, schedule, and comments with icons and action buttons.
- Custom pull-to-refresh component with consistent theming.
- Smooth page transitions: fade animation between all screens (already in _layout.tsx).
- Ships three builds: `arm64`, `arm32`, and `universal` (universal contains all architectures).
- Bumps the Android versionCode to 57.

## v5.4.4 — Phosphor icons + compact player redesign

`CURRENT / STANDARD RELEASE / ANDROID 9+ / ARM64 + ARM32 + UNIVERSAL`

- Replaced all Ionicons/MaterialCommunityIcons in the player with Phosphor Icons for a polished, consistent look.
- Top bar: back, title, speed icon, subtitle icon, server pill, settings gear.
- Settings panel stripped to quality selection only — inline list, no modal.
- Speed and subtitle selection moved to top bar icon buttons.
- Action rail: volume, skip-10, prev-ep, play/pause, next-ep, skip-10, fullscreen.
- Chapter markers now yellow (#FFD600) for intro/outro.
- Backward/forward seek buttons: thin SkipBack/SkipForward icons.
- All control sizes trimmed ~15-20% for compact inline player.
- Bumps the Android versionCode to 55.

## v5.4.3 — Subtitle & fullscreen overhaul

`CURRENT / STANDARD RELEASE / ANDROID 9+ / ARM64 + ARM32 + UNIVERSAL`

- Fixed subtitle parser: accepts VTT/SRT/ASS timestamp formats (`hh:mm:ss`, `mm:ss`, `ss.mmm`), proxied URL format detection (decodes `%2F` paths), content-sniffing fallback when URL detection fails, language normalization (`english` → `en`, `en-US` → `en`), cue text cleaning (HTML entities, style tags).
- Fixed subtitle loading: HTTP status check before parsing, fetch headers for CORS, proxy URL detection, `matchSubtitleTrack` for language matching, subtitle preferences now persist via `saveSubtitlePreferences`, subtitle wrapper positioned above timeline in fullscreen.
- Fixed fullscreen: `enterFullscreen()` closes all modals and forces controls visible, back button exits fullscreen first before leaving screen, fullscreen shell gets `zIndex: 50` + black background, landscape padding wider, auto-hide reset includes fullscreen toggle.
- Fixed dead controls: SUB pill badge opens server modal, Settings QUALITY button opens quality modal, Settings SERVER button opens server modal, selections close modals properly.
- Server list accepts all servers from the backend (Momo, Niko, Ally, Pewe, etc.); only Flixcloud filtered out; deduplicates by display name.
- Embed player mounts only as last resort after ALL servers return no direct/proxy sources.
- Controls overflow fixed: top bar compact inline (speed/PiP only in fullscreen), gaps 10→2, buttons 36→32dp, title shrinks, bottom rail reduced, orientation-lock/download hidden in inline mode.
- Watch preferences (autoNext, autoSkip, speed) now persist correctly (autoSkip was missing from save dependency array).
- Ships three builds: `arm64`, `arm32`, and `universal` (universal contains all architectures).
- Bumps the Android versionCode to 54.

## v5.4.1 — Subtitle cue fix

`CURRENT / STANDARD RELEASE / ANDROID 9+ / ARM64 + ARM32 + UNIVERSAL`

- Fixes subtitles never showing on Watch: the VTT parser dropped every cue when the timestamp line uses the standard ` --> ` separator with spaces (end-time split produced an empty string → `NaN`). `lib/subtitle-parser.ts` now trims before splitting; verified live against a real proxied `eng-2.vtt` (304 cues parsed, correct active cue at 43s, empty at 10s, `enabled:false` stays hidden).
- Ships three builds: `arm64`, `arm32`, and `universal` (universal contains all architectures).
- Bumps the Android versionCode to 52.

## v5.4.0 — Watch playback fix + font unification

`CURRENT / STANDARD RELEASE / ANDROID 9+ / ARM64 + ARM32 + UNIVERSAL`

- Fixes `PLAYER · ExoPlaybackException: ERROR_CODE_IO_BAD_HTTP_STATUS` on `SERVER · MOMO · PROXY`.
- Root cause: the backend now returns pre-proxied stream URLs (`/api/v1/proxy?...`, `verification: "proxy"`) and the client wrapped them a second time. The backend rejects proxy-of-proxy targets with `403 {"error":"proxy target not allowed"}`. `lib/aniraku-api.ts` now detects already-proxied URLs (`isAnirakuProxyUrl`) and plays them as-is; `app/watch/[id].tsx` applies the same guard for the video source and headers.
- TRY AGAIN / SWITCH SERVER now recover instead of replaying the same 403: Momo and Niko resolve to the same upstream, so the fix is at URL construction, not provider hopping.
- Unifies the Watch page typography with the rest of the app: removes `Caveat-Bold` / `HennyPenny-Regular` headings on Watch (`You are watching`, `List of episodes`, player title, skip pill, quality/source rows) in favor of the standard SpaceGrotesk sizes (`21 / 900` section headings, `14 / 700` player title, `13 / 900` pills) plus monospace eyebrows — matching Anime-detail and other screens. Sleep-timer heading/pill and comment reply bar updated to match.
- Ships three builds: `arm64`, `arm32`, and `universal` (universal contains all architectures).
- Bumps the Android versionCode to 51.

## v5.3.0 — Minor bug fixes

`CURRENT / STANDARD RELEASE / ANDROID 9+ / ARM64 + ARM32 + UNIVERSAL`

- Fixes the `cannot add 'postgres_changes' callbacks for realtime:watch-history … after 'subscribe()'` crash that forced the "Aniraku needs to restart this screen" state.
- Root cause was in `useWatchHistory` (shared by Anime-detail `app/anime/[id].tsx` and Watch `app/watch/[id].tsx`): both screens stay mounted in the router stack and opened the same realtime topic, so the second subscription threw. Each screen now uses its own realtime topic and realtime failures degrade gracefully instead of crashing.
- Ships three builds: `arm64`, `arm32`, and `universal` (universal contains all architectures).
- Removes the unused GIF picker and Giphy API integration from comments (comments are text-only now).
- Minor bug fixes and stability improvements.
- Bumps the Android versionCode to 50.

## v4.8.1 — Niko and Momo Provider Support

`CURRENT / STANDARD RELEASE / ANDROID 9+ / ARM32 + ARM64`

- Adds native provider-family routing for Niko and Momo.
- Preserves direct, proxy, and verified embedded playback for both providers.
- Keeps the existing provider fallback and release build configuration intact.

## v4.8.0 — FlixCloud Provider Release

`CURRENT / STANDARD RELEASE / ANDROID 9+ / ARM32 + ARM64`

- Adds Yuta and Syota servers powered by FlixCloud, scraped from AnimeX watch pages.
- FlixCloud provides dual-audio embed sources with both Sub and Dub tracks selectable from the player's audio settings.
- Servers appear alongside existing Miruro providers (Bonk, Pewe, Ally) when the backend resolves sources from AnimeX.
- Fixes a routing issue where switching to FlixCloud servers sent the individual server name instead of the provider family to the stream endpoint.
- Retains future-release protection, exact episode metadata, AniList client, Schedule, buffering indicator, Downloads, fullscreen, AniSkip, and Relations.

## v4.6.2 — Stable direct-client release

`CURRENT / STANDARD RELEASE / ANDROID 9+ / ARM32 + ARM64`

- Moves public AniList metadata reads to the native client instead of sending them through the shared Aniraku backend IP.
- Adds client-side request coalescing, bounded pacing, response caching, stale-cache recovery, and Retry-After handling.
- Consolidates the Home AniList request into one GraphQL operation to reduce startup traffic.
- Increments the Android versionCode to 44 and preserves the compatibility-focused legacy architecture configuration.
- Publishes a universal APK with packaged JavaScript, ARM32/ARM64 libraries, and a SHA-256 verification sidecar.

## v4.2 — Rebuffer continuity

`CURRENT / STANDARD RELEASE / ANDROID 9+ / ARM32 + ARM64`

- Fixes the periodic Watch-history refresh that could be treated as a new initial resume request after playback had already started.
- Prevents rebuffer recovery from explicitly seeking backward to an older synchronized position, preserving the active forward buffer and avoiding the associated repeated decoded frame.
- Applies persisted history only once during fresh source startup and uses Android's efficient single-player surface.
- Retains the 120-second time-priority reserve, 20-second recovery cushion, automatic byte allocator, adaptive persistent cache, provider parity, source recovery, Downloads eligibility, fullscreen, AniSkip, and Relations.

## v4.1.2 — Playback continuity

`CURRENT / STANDARD RELEASE / ANDROID 9+ / ARM32 + ARM64`

- Extends the native Media3 time-priority reserve to 120 seconds and raises the recovery cushion to 20 seconds before playback resumes after buffering.
- Retains automatic byte allocation rather than forcing a small application-level byte ceiling.
- Sizes Android persistent video caching from 256 MiB to 4 GiB based on available device storage while retaining 2 GiB free for Android.
- Preserves the no-corrective-seek rebuffer path, provider parity, source recovery, Downloads eligibility, fullscreen, AniSkip, and Relations.

## v2.0.Alpha — New package identity

`CURRENT / STANDARD RELEASE / ANDROID 9+ / ARM32 + ARM64`

- Migrates the Android application identity from `aniraku.anine.app` to `aniraku.anime.app`.
- Requires removal of the legacy alpha before installation; Android treats the new package as a separate app.
- Carries forward native playback continuity correction, direct quality selection, bounded forward preload, faster source startup, and the compact Nothing OS-inspired player surface.
- Publishes the universal release APK through GitHub and the public Orion Store path.

## v1.8.Alpha — Playback control and preload

- Added direct in-player quality selection for provider-supplied variants such as 1080p, 720p, and 480p.
- Increased bounded forward media preload to 45 seconds without deliberately delaying initial playback.

## v1.7.Alpha — Rebuffer continuity

- Added native rebuffer-resume correction to prevent an eligible buffering recovery from visibly replaying a prior frame.

## v1.0.Alpha — Native foundation

- Replaced the prior wrapper approach with a native Android application built with Expo and React Native.
- Shipped discovery, account synchronization, native playback coordination, library functions, and direct-distribution release tooling.

---

`SIGNAL / CURRENT BUILD FIRST`

[README](./README.md) · [Latest release](https://github.com/Aniraku/Aniraku-App/releases/latest) · [Security](./SECURITY.md) · [Contributing](./CONTRIBUTING.md)
