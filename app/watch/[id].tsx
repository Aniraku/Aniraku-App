import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocalSearchParams, router } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useQuery } from "@tanstack/react-query";
import { parseRouteEpisode, parseRouteId } from "@/lib/route-params";
import * as Network from "expo-network";
import { ActivityIndicator, Animated, BackHandler, Dimensions, FlatList, LayoutChangeEvent, Linking, Modal, PanResponder, Platform, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from "react-native";
import { Image } from "expo-image";
import Video, { SelectedVideoTrackType, type OnProgressData, type OnLoadData, type OnBufferData, type VideoRef } from "react-native-video";
import { useKeepAwake } from "expo-keep-awake";
import { StatusBar } from "expo-status-bar";
import * as ScreenOrientation from "expo-screen-orientation";
import * as Brightness from "expo-brightness";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import {
  ArrowLeft, Gear, Speedometer, Subtitles, SpeakerHigh, SpeakerNone,
  SkipBack, SkipForward, Play, Pause, ArrowsOut, ArrowsIn, Check, X,
  Lock, Rewind, FastForward, Download, DownloadSimple, CaretRight,
  Sun, PictureInPicture
} from "phosphor-react-native";
import { anirakuProxyRequestHeaders, anirakuProxyUrl, getAnimeMetadata, getEpisodes, getServers, getStream, getPlaybackType, isAnirakuProxyUrl, nativePlaybackHeaders, readAnimeCache, readEpisodesCache, sourceVerification, getLanguageTrackCached } from "@/lib/aniraku-api";
import { getAnimeById, getKnownMalId, getMalIdByAnimeId } from "@/lib/anilist";
import { applyEpisodeFallbackMetadata } from "@/lib/episode-fallbacks";
import {
  activeSkipKind,
  autoQualityLine,
  chapterTrackSegments,
  directSources,
  embedSources,
  episodePageCount,
  episodePageFor,
  episodePageSlice,
  hasConfirmedPlaybackStart,
  humanPlayerError,
  isAutoQuality,
  isHentaiAnime,
  isOfflinePlaybackSource,
  isProxySource,
  isResumablePosition,
  liveRenditionHeight,
  resolveHistoryResume,
  resolveResumeOnSwitch,
  resolveRemountSeekPosition,
  resolveSkipFetchStatus,
  FUTURE_RELEASE_MESSAGE,
  isConfirmedFutureRelease,
  mergeSkipSegments,
  nativeSources,
  normalizeAniSkipSegments,
  providerSkipSegments,
  proxySources,
  shouldPreferEmbed,
  shouldRefreshSameProvider,
  shouldRetryProxiedSourceAfterDirect,
  shouldApplyInitialHistoryResume,
  shouldMountReplacementSource,
  shouldHoldRebufferWatermark,
  streamCacheKey,
  type Language,
  type RetryReason,
  type SkipFetchStatus,
  type SkipKind,
  type SkipSegments,
} from "@/lib/watch-engine";
import { useDownloadQueue } from "@/hooks/use-downloads";
import { streamPoolNative } from "@/lib/stream-pool-native";
import { isSegmentPoolEligible } from "@/lib/stream-pool";
import { animeTitle, type Episode, type Server, type StreamResponse, type StreamSource } from "@/lib/types";
import { useNsfwViewGate } from "@/lib/nsfw-preference";
import { ContentLock } from "@/components/content-lock";
import { useWatchHistory } from "@/hooks/use-watch-history";
import { useEpisodeRatings } from "@/hooks/use-episode-ratings";
import { AnimeComments } from "@/components/anime-comments";
import { useProviderSync } from "@/hooks/use-provider-sync";
import { useAnirakuAuth } from "@/providers/auth-provider";
import { findOfflineDownload, findOfflineDownloadForPlayback, removeOfflineDownload, selectDownloadSourceForQuality, selectMaximumQualityDownload, type OfflineDownload } from "@/lib/downloads";
import { isDownloadableSource } from "@/lib/download-policy";
import { DownloadSheet, type DownloadSheetOption } from "@/components/download-sheet";
import { APP_CONFIG } from "@/lib/app-config";
import { showThemedDialog } from "@/components/choice-sheet";
import { adaptiveBitrateCapOptions, directSourceQualityOptions, selectedWatchQuality, type WatchQualityOption } from "@/lib/watch-quality";
import { buildDashQualityOptions, buildHlsQualityOptions, codecFamilyLabel, hlsVariantsCacheKey, originalStreamUrl, parseDashRepresentations, parseHlsAudioRenditions, parseHlsMasterVariants, shouldRefetchVariants, shouldRefreshMasterOnVariantError, variantUrlForHeight, type HlsVariant, type VariantsCacheScope } from "@/lib/hls-variants";
import { AppIcon } from "@/components/app-icon";
import { EmbedPlayer } from "@/components/embed-player";
import { DotLabel, NothingButton, NothingCard, nothing } from "@/components/nothing-ui";
import { NativeScreen } from "@/components/screen";
import { SubtitleRenderer } from "@/components/subtitle-renderer";
import { File } from "expo-file-system";
import { SleepTimerPill } from "@/components/sleep-timer";
import { chrome } from "@/components/player/chrome-styles";
import { parseSubtitle, detectSubtitleFormat, detectSubtitleFormatFromContent, findActiveCues, matchSubtitleTrack, type SubtitleCue } from "@/lib/subtitle-parser";
import { loadSubtitlePreferences, saveSubtitlePreferences, SUBTITLE_FONTS, BG_OPACITY_PRESETS, OUTLINE_PRESETS, clampSubtitleOffset, formatSubtitleOffset, SUBTITLE_OFFSET_MIN, SUBTITLE_OFFSET_MAX, SUBTITLE_OFFSET_STEP, type SubtitlePreferences } from "@/lib/subtitle-preferences";
import { resolveNextEpisode, resolvePrevEpisode } from "@/lib/up-next";
import { PATREON_URL } from "@/lib/support";
import { t } from "@/lib/i18n";
import { levelDeltaForSwipe, playerGestureZone, seekDeltaLabel, seekTargetForDrag, snapLevel } from "@/lib/player-gestures";

const EPISODE_PAGE_SIZE = 50;
const RESUME_MIN_TIME = 30;
// One tap window drives every multi-tap decision: the single-tap controls
// toggle delay, follow-up tap detection, and the tap-chain reset. Splitting
// this (200ms toggle vs 350ms chain) let the first tap fire the toggle
// before the second tap landed, so double-taps read as "controls flashed
// and no seek".
const TAP_WINDOW_MS = 300;
const SKIP_HOLD_MS = 400;
// ── Gesture boundaries: each gesture owns its zone, no overlaps ──
const TAP_SLOP_PX = 14; // max move to still count as a tap
const SWIPE_BOUND = 120; // episode-swipe travel before rubber-band resistance
/** Progressive resistance past a drag bound — nothing stops dead. */
function rubberband(overshoot: number, dimension = 320, constant = 0.55) {
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}
const HOLD_DRIFT_PX = 26; // wobble tolerated while holding still (2x arm / hold) before it cancels
const SWIPE_ACTIVATE_PX = 22; // vertical travel before brightness/volume engages
const SWIPE_DIRECTION_RATIO = 1.4; // |dy| must dominate |dx| or swipe is ignored
const LONG_PRESS_MS = 550; // still-finger delay before center-hold → 2x
const HOLD_SEEK_MS = 350; // still-finger delay before double/triple-tap-hold → continuous skip
const TAP_ACTION_COOLDOWN_MS = 150; // min gap between any action (seek/toggle) and the next
// One zone for everything: outer 35% = brightness/volume swipe + double-tap
// seek · middle = 2x hold + play/pause. playerGestureZone owns the boundary
// math so the PanResponder, HUD and tests cannot drift apart.
const STREAM_CACHE_TTL_MS = 30_000;
const STARTUP_WATCHDOG_MS = 6_000;
const SKIP_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const ANISKIP_TIMEOUT_MS = 8_000;
const UP_NEXT_AUTOPLAY_SECONDS = 5;
const EMPTY_EPISODES: Episode[] = [];

type CachedStream = { savedAt: number; data: StreamResponse };
type WatchPreferences = { speed?: number; autoPlayNext?: boolean };

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const rounded = Math.floor(seconds);
  const hours = Math.floor(rounded / 3600);
  const minutes = Math.floor((rounded % 3600) / 60);
  const secs = rounded % 60;
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  return `${minutes}:${String(secs).padStart(2, "0")}`;
}

function skipCacheKey(malId: number, episode: number) {
  return `aniraku-skip-v2:${malId}:${episode}`;
}

type ProviderQualityMap = Record<string, string>;
const PROVIDER_QUALITY_KEY = "aniraku.provider-quality.v1";

async function readProviderQualityMap(): Promise<ProviderQualityMap> {
  try {
    const raw = await AsyncStorage.getItem(PROVIDER_QUALITY_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed as ProviderQualityMap : {};
  } catch { return {}; }
}

/** Remembers a manual per-server quality ("1080p") so Auto can re-apply it. */
async function rememberProviderQuality(providerId: string | undefined, quality: string | null) {
  if (!providerId) return;
  try {
    const map = await readProviderQualityMap();
    if (quality) map[providerId] = quality;
    else delete map[providerId];
    await AsyncStorage.setItem(PROVIDER_QUALITY_KEY, JSON.stringify(map));
  } catch { /* preference loss is acceptable */ }
}

// ── Track 5.1: Cold-start measurement (dev only) ──
const _watchMountTime = __DEV__ ? Date.now() : 0;
if (__DEV__) console.log("[watch] mount t=0");

export default function WatchScreen() {
  const params = useLocalSearchParams<{ id?: string | string[]; episode?: string | string[]; title?: string; image?: string; offline?: string; language?: string | string[]; download?: string | string[] }>();
  const wantsOfflinePlayback = params.offline === "1";
  const routeLanguage: Language | null = params.language === "dub" ? "dub" : params.language === "sub" ? "sub" : null;

  const animeId = parseRouteId(params.id) ?? -1;
  const invalidId = animeId <= 0;
  const episode = parseRouteEpisode(params.episode);
  // ── Offline state ──
  const [isOffline, setIsOffline] = useState(false);
  useEffect(() => {
    const sub = Network.addNetworkStateListener((state) => { setIsOffline(!state.isConnected); });
    Network.getNetworkStateAsync().then((state) => { setIsOffline(!state.isConnected); }).catch(() => {});
    return () => sub.remove();
  }, []);
  const animeQuery = useQuery({
    queryKey: ["watch-anime", animeId],
    queryFn: async () => {
      if (isOffline) {
        const cached = await readAnimeCache(animeId);
        return cached;
      }
      try { return await getAnimeMetadata(animeId); } catch { return getAnimeById(animeId); }
    },
    enabled: Number.isFinite(animeId) && animeId > 0,
    staleTime: 10 * 60_000,
    retry: 1,
  });
  const title = params.title || (animeQuery.data ? animeTitle(animeQuery.data) : "Aniraku stream");
  const image = params.image || animeQuery.data?.coverImage?.extraLarge || animeQuery.data?.coverImage?.large || "";
  const watchBackdrop = animeQuery.data?.bannerImage || image;
  const auth = useAnirakuAuth();
  const history = useWatchHistory();
  const ratings = useEpisodeRatings(animeId);
  const providerSync = useProviderSync();
  const episodeQuery = useQuery({ queryKey: ["watch-episodes", animeId], queryFn: async () => {
    if (isOffline) { const cached = await readEpisodesCache(animeId); return cached ?? []; }
    return getEpisodes(animeId);
  }, enabled: Number.isFinite(animeId) && animeId > 0, staleTime: 60_000 });
  const canonicalEpisodes = episodeQuery.data ?? EMPTY_EPISODES;
  // The backend serves episodes with AniZip + TMDB metadata already merged
  // (titles + image.tmdb.org thumbnails) — only the display guards/fallbacks
  // are applied client-side. No second network call.
  const displayEpisodes = useMemo(
    () => applyEpisodeFallbackMetadata(canonicalEpisodes, { fallbackThumbnail: watchBackdrop, fallbackTitle: title, isMovie: animeQuery.data?.format === "MOVIE" }),
    [canonicalEpisodes, watchBackdrop, title, animeQuery.data?.format],
  );
  const selectedEpisode = displayEpisodes.find((item) => item.number === episode);
  const episodeIsKnown = useMemo(() => canonicalEpisodes.some((item) => item.number === episode), [canonicalEpisodes, episode]);
  const invalidEpisode = Boolean(episodeQuery.isSuccess && canonicalEpisodes.length && !episodeIsKnown);
  const futureRelease = isConfirmedFutureRelease({
    episodeNumber: episode,
    episodes: canonicalEpisodes,
    status: animeQuery.data?.status,
    nextAiringEpisode: animeQuery.data?.nextAiringEpisode,
    hasConfirmedEpisodeList: episodeQuery.isSuccess && canonicalEpisodes.length > 0,
  });
  // Hentai titles have no direct/proxy streams — route them to embedded WebView.
  const isHentai = useMemo(
    () => isHentaiAnime({ isAdult: animeQuery.data?.isAdult, genres: animeQuery.data?.genres }),
    [animeQuery.data?.isAdult, animeQuery.data?.genres],
  );
  // SFW gate: adult titles opened from history/deep links stay locked.
  const nsfwBlocked = useNsfwViewGate();
  useKeepAwake("aniraku-watch");

  // ── Player state (react-native-video) ──
  const videoRef = useRef<VideoRef>(null);
  const [playerStatus, setPlayerStatus] = useState<"idle" | "loading" | "playing" | "paused" | "error">("idle");
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [playableDuration, setPlayableDuration] = useState(0);
  const [videoTracks, setVideoTracks] = useState<any[]>([]);
  // Real renditions parsed out of the provider's Auto URL (HLS master or DASH
  // manifest) — kept around while a parsed variant is mounted so the menu can
  // offer Auto + siblings without re-fetching.
  const [parsedQualityOptions, setParsedQualityOptions] = useState<WatchQualityOption[] | null>(null);
  const [parsedQualityNote, setParsedQualityNote] = useState<string | null>(null);

  // ── App state ──
  const [language, setLanguage] = useState<Language>(routeLanguage ?? "sub");

  const [providers, setProviders] = useState<Record<Language, Server[]>>({ sub: [], dub: [] });
  const [serverIndex, setServerIndex] = useState(0);
  const [stream, setStream] = useState<StreamResponse | null>(null);
  const [source, setSource] = useState<StreamSource | null>(null);
  const [embedSource, setEmbedSource] = useState<StreamSource | null>(null);
  const [useSourceProxy, setUseSourceProxy] = useState(false);
  const [playbackHeaders, setPlaybackHeaders] = useState<Record<string, string> | undefined>();
  const [loadingServers, setLoadingServers] = useState(true);
  const [serverAttempt, setServerAttempt] = useState(0);
  const [loadingStream, setLoadingStream] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [sourceRevision, setSourceRevision] = useState(0);
  const [speed, setSpeed] = useState(1);
  // Video fit: "contain" letterboxes, "cover" crop-zooms to fill the shell.
  const [fillMode, setFillMode] = useState<"contain" | "cover">("contain");
  const [preferencesReady, setPreferencesReady] = useState(false);
  const [showControls, setShowControls] = useState(true);
  type ActivePanel = "settings" | "subtitles" | "speed" | "server" | "chapters" | "source" | "quality" | null;
  const [activePanel, setActivePanel] = useState<ActivePanel>(null);
  const [manualFullscreen, setManualFullscreen] = useState(false);
  const [episodeSearch, setEpisodeSearch] = useState("");
  const [episodePage, setEpisodePage] = useState(0);
  const [progressWidth, setProgressWidth] = useState(0);
  // Scrub bar: position rides an Animated.Value (no re-render per move);
  // React state only carries the throttled preview label and the scrubbing flag.
  const dragPctAnim = useRef(new Animated.Value(0)).current;
  const dragPctRef = useRef(0);
  const lastPreviewUpdate = useRef(0);
  const [dragPreviewPct, setDragPreviewPct] = useState<number | null>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [skipSegments, setSkipSegments] = useState<SkipSegments>({ intro: null, outro: null });
  // AniSkip telemetry (Track 4): distinguishes "no skip data" (empty) from
  // "request timed out" (timeout) in the error-card diagnostic line.
  const [skipFetchStatus, setSkipFetchStatus] = useState<SkipFetchStatus>("idle");
  const [resumePosition, setResumePosition] = useState<number | null>(null);
  const [offlineDownload, setOfflineDownload] = useState<OfflineDownload | null>(null);
  const [downloadMessage, setDownloadMessage] = useState<string | null>(null);
  const [downloadSheetOpen, setDownloadSheetOpen] = useState(false);
  const [downloadOptions, setDownloadOptions] = useState<DownloadSheetOption[]>([]);
  const downloadIntentHandled = useRef(false);
  const [requestedQuality, setRequestedQuality] = useState("auto");
  const [adaptiveBitrateCap, setAdaptiveBitrateCap] = useState<number | null>(null);
  // Audio-preserving rendition pin: on masters with a separate audio group,
  // quality rows mount the MASTER and pin the height here (a bare variant URL
  // would drop the audio group and play silent). Cleared when the source URL
  // changes (provider/episode/offline mount) and by non-cap picks.
  const [videoTrackSelection, setVideoTrackSelection] = useState<{ type: SelectedVideoTrackType; value: number } | null>(null);
  /** The sourceRevision a cap mount produced — that revision keeps its pin. */
  const capMountNonce = useRef(0);
  // The rendition pin survives only the sourceRevision a cap mount created —
  // every other remount (episode, provider, retry, offline bundle) unpins.
  useEffect(() => {
    if (capMountNonce.current === sourceRevision) return;
    setVideoTrackSelection(null);
  }, [sourceRevision]);
  const [subtitlePrefs, setSubtitlePrefs] = useState<SubtitlePreferences | null>(null);
  const [activeSubtitles, setActiveSubtitles] = useState<SubtitleCue[]>([]);
  const [playerLocked, setPlayerLocked] = useState(false);
  const [lastPlayerError, setLastPlayerError] = useState<string | null>(null);
  const [sleepRemaining, setSleepRemaining] = useState<number | null>(null);
  const [is2xSeeking, setIs2xSeeking] = useState(false);
  const [doubleTapSide, setDoubleTapSide] = useState<"left" | "right" | null>(null);
  const [doubleTapSeconds, setDoubleTapSeconds] = useState(10);
  const doubleTapAnim = useRef(new Animated.Value(0)).current;
  const doubleTapGen = useRef(0);
  const skipHoldTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const skipHoldSide = useRef<"left" | "right" | null>(null);
  const doubleTapTouch = useRef(false);
  // Triple-tap tracking
  const tapCountRef = useRef(0);
  const tapCountTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Multi-tap seek: the pending jump fires on touch-UP; a held 2nd/3rd touch
  // fires it on the hold timer instead and keeps skipping while held.
  const lastActionTimeRef = useRef(0);
  const pendingMultiSeekRef = useRef<{ side: "left" | "right"; seconds: number } | null>(null);
  const holdSeekTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdSeekFiredRef = useRef(false);
  const chainSeekAppliedRef = useRef<{ side: "left" | "right"; seconds: number } | null>(null);
  // PiP entry: probed on first use — the button hides where the device
  // reports no enterPictureInPicture API. Status tracking below keeps
  // refs (not state) current while the system owns the frame.
  const [pipAvailable, setPipAvailable] = useState(true);
  // PiP status: while the system owns the frame, activity pauses UI updates.
  const [, setPipActive] = useState(false);
  const pipActiveRef = useRef(false);
  // Live ExoPlayer rendition feeding the `Auto · 720p` line.
  const [liveHeight, setLiveHeight] = useState<number | null>(null);
  // Up-next card: appears near the finish line, waits for the user — never
  // auto-plays. Manual PLAY NOW or dismiss.
  const [upNextVisible, setUpNextVisible] = useState(false);
  const upNextShownFor = useRef<string | null>(null);
  // Auto-play next episode preference (default OFF = wait for the user, the
  // historic behavior). The countdown only runs while this is on.
  const [autoPlayNext, setAutoPlayNext] = useState(false);
  // Seconds left on the Up Next auto-play countdown; null = not counting.
  const [upNextCountdown, setUpNextCountdown] = useState<number | null>(null);
  const [volumeHud, setVolumeHud] = useState<number | null>(null);
  const [brightnessHud, setBrightnessHud] = useState<number | null>(null);
  const [seekHud, setSeekHud] = useState<{ target: number; delta: number } | null>(null);
  const [volume, setVolume] = useState(1.0);
  const [brightness, setBrightness] = useState(0.5);
  const lockedSpeed = useRef(1);
  const markedComplete = useRef(false);
  const sleepFired = useRef(false);
  // The gesture PanResponder is created ONCE; its callbacks read these
  // mirrors instead of closing over state. Closing over brightness/volume
  // recreated the responder mid-gesture (handlers swapped under the active
  // touch), and the hold-2x path read a stale `is2xSeeking` on release so
  // the speed never restored.
  const brightnessRef = useRef(brightness);
  const volumeRef = useRef(volume);
  const mutedRef = useRef(muted);
  const is2xSeekingRef = useRef(is2xSeeking);
  const stageWidthRef = useRef(0);
  const gestureStartTimeRef = useRef(0);
  const seekTargetRef = useRef<number | null>(null);
  const hudHideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => { brightnessRef.current = brightness; }, [brightness]);
  useEffect(() => { volumeRef.current = volume; }, [volume]);
  useEffect(() => { mutedRef.current = muted; }, [muted]);
  useEffect(() => { is2xSeekingRef.current = is2xSeeking; }, [is2xSeeking]);

  // Do NOT force landscape on load — the inline player must stay inline until
  // the user taps fullscreen. Forcing LANDSCAPE here rotated the whole
  // activity on first frame, which looked like "tap opens fullscreen with no UI"
  // (controls start hidden, so the rotated video showed nothing).
  // Fullscreen is entered explicitly via enterFullscreen() only.
  useEffect(() => () => { if (Platform.OS !== "web") void ScreenOrientation.unlockAsync().catch(() => {}); }, []);

  // Fullscreen entry forces landscape even with system auto-rotate OFF (a
  // sensor lock alone keeps portrait when the user holds the phone upright,
  // which read as "fullscreen does nothing"). Fixed normal landscape;
  // exiting fullscreen unlocks again.
  const lockForceLandscape = useCallback(() => {
    if (Platform.OS === "web") return;
    if (Platform.OS === "android") {
      void ScreenOrientation.lockPlatformAsync({ screenOrientationConstantAndroid: 0 }).catch(() => {
        void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => {});
      });
      return;
    }
    void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => {});
  }, []);

  const streamCache = useRef(new Map<string, CachedStream>());
  const blockedProviders = useRef(new Set<string>());
  const refreshAttempted = useRef(new Set<string>());
  const forceRefresh = useRef(false);
  const sourceStarted = useRef(false);
  const sourceFirstFrame = useRef(false);
  const sourceMounted = useRef(false);
  const sourceAttempt = useRef(0);
  const sourceFailureHandled = useRef<string | null>(null);
  const lastHistorySync = useRef(0);
  const lastProviderSync = useRef(0);
  const skipSegmentsRef = useRef(skipSegments);
  const pendingResume = useRef<number | null>(null);
  // Seek target stashed when an error remounts the player (pool demotion,
  // proxy retry, variant refresh, provider failover) — applied once in
  // onLoad so the remount lands back on the intended position instead of
  // restarting the episode at 0:00.
  const remountSeek = useRef<number | null>(null);
  const historyResumeRequestedFor = useRef<string | null>(null);
  const initialHistoryResumeApplied = useRef(false);
  const activeProviderId = useRef<string | null>(null);
  const lastStablePlaybackTime = useRef(0);
  const rebufferSeen = useRef(false);
  const intentionalSeekUntil = useRef(0);
  const adaptiveCapSourceUrl = useRef<string | null>(null);
  // One cache entry per master playback URL. Entries are dropped only when the
  // variants scope rotates (provider / episode / refresh / master) — opening
  // the settings sheet changes none of those, so it never re-fetches.
  const hlsVariantsCache = useRef(new Map<string, { options: WatchQualityOption[]; variants: HlsVariant[]; audioRenditions?: Map<string, string> }>());
  const parsedOptionsRef = useRef<{ key: string; options: WatchQualityOption[] } | null>(null);
  // Raw parsed renditions for the current master: downloads fetch the exact
  // variant URL for the chosen height, and the token guard re-resolves the
  // same height after a master refresh.
  const parsedVariantsRef = useRef<{ key: string; variants: HlsVariant[] } | null>(null);
  const variantsScopeRef = useRef<VariantsCacheScope | null>(null);
  // Single-refresh flag for the variant token-expiry guard: the mounted
  // variant URL that already earned its one master refresh. Reset on every
  // provider / episode / language / retry switch so a fresh mount retries once.
  const variantTokenRefreshAttempted = useRef<string | null>(null);
  const autoQualityAppliedFor = useRef<string | null>(null);

  const activeProviders = providers[language] ?? [];
  const activeProvider = activeProviders[serverIndex];

  // Embed-only catalog (hentai): the backend ships embed sources and zero
  // native ones across EVERY discovered server. Mount the first embed
  // immediately — no refresh + rotation rounds — exactly like the website.
  // This does not depend on the isAdult metadata flag, so titles whose
  // metadata lacks the flag still play.
  const discoveredServers = useMemo(() => [...providers.sub, ...providers.dub], [providers]);
  const discoveredNativeCount = useMemo(() => {
    let count = 0;
    for (const server of discoveredServers) {
      const initial = { sources: server.sources ?? [] };
      if (directSources(initial).length > 0 || proxySources(initial).length > 0) count += 1;
    }
    return count;
  }, [discoveredServers]);
  const discoveredEmbed = useMemo(() => {
    for (const server of discoveredServers) {
      const first = embedSources({ sources: server.sources ?? [] })[0];
      if (first) return first;
    }
    return null;
  }, [discoveredServers]);
  const embedOnlyCatalog = discoveredServers.length > 0 && discoveredNativeCount === 0 && discoveredEmbed != null;
  const { filteredEpisodes, totalEpisodePages, safeEpisodePage, pagedEpisodes } = useMemo(() => {
    const term = episodeSearch.trim().toLowerCase();
    let filtered = term
      ? displayEpisodes.filter((item) => String(item.number).includes(term) || String(item.title || "").toLowerCase().includes(term))
      : displayEpisodes;
    const pageCount = episodePageCount(filtered.length);
    const safePage = Math.max(0, Math.min(episodePage, pageCount - 1));
    return { filteredEpisodes: filtered, totalEpisodePages: pageCount, safeEpisodePage: safePage, pagedEpisodes: episodePageSlice(filtered, safePage) };
  }, [displayEpisodes, episodePage, episodeSearch]);

  // Non-HLS playback has no master manifest to parse — the sources the
  // provider actually returned are the honest quality list (directSource-
  // QualityOptions). Parsed HLS/DASH variants still win in displayedQuality-
  // Options when present.
  const sourceQualityOptions = useMemo(() => directSourceQualityOptions(stream, source), [source, stream]);
  const adaptiveCapOptions = useMemo(() => adaptiveBitrateCapOptions(source, videoTracks), [videoTracks, source]);
  const activeAdaptiveCap = adaptiveCapOptions.find((option) => option.maxVideoBitrate === adaptiveBitrateCap);
  const displayedQuality = activeAdaptiveCap?.label ?? selectedWatchQuality(source, requestedQuality);
  const maximumDownloadSource = useMemo(() => selectMaximumQualityDownload(stream?.sources ?? activeProvider?.sources ?? []), [activeProvider?.sources, stream?.sources]);
  // Upfront affordance: embed and dead sources can never be saved — dim the button, say why on press.
  const downloadBlocked = Boolean(source && (getPlaybackType(source) === "embed" || sourceVerification(source) === "dead"));
  // Server picker lists only providers that actually carry something to play
  // (stream sources) — every row is backend-listed, never a fixed fallback
  // name. Original indices are kept so selectServer stays aligned with
  // activeProviders.
  const selectableProviders = useMemo(() => activeProviders
    .map((provider, index) => ({ provider, index }))
    .filter(({ provider }) => (provider.sources?.length ?? 0) > 0),
  [activeProviders]);
  const currentRating = ratings.scoreFor(episode) ?? 0;
  const skipKind = activeSkipKind(skipSegments, currentTime);

  // ── Subtitle loading ──
  useEffect(() => { loadSubtitlePreferences().then(setSubtitlePrefs).catch(() => {}); }, []);

  const parsedCuesRef = useRef<SubtitleCue[]>([]);
  const currentTimeRef = useRef(0);
  currentTimeRef.current = currentTime;
  const durationRef = useRef(0);
  durationRef.current = duration;
  // Timing-offset mirror: the subtitle fetch effect reads it without
  // re-running whenever the user nudges the value, while the active-cue
  // effect below re-runs on every offset change.
  const subtitleOffsetRef = useRef(0);
  subtitleOffsetRef.current = subtitlePrefs?.timeOffset ?? 0;
  // Mirrors for the quality effect: it depends on scalar snapshots (url, type,
  // serialized headers) instead of these objects, so unrelated identity churn
  // never re-fetches the master — only real scope changes do.
  const sourceMirrorRef = useRef(source);
  sourceMirrorRef.current = source;
  const playbackHeadersMirrorRef = useRef(playbackHeaders);
  playbackHeadersMirrorRef.current = playbackHeaders;
  // PiP-safe mirrors: refs keep tracking while setState is paused in PiP.
  const playableDurationRef = useRef(0);

  const updateSubtitlePrefs = useCallback((patch: Partial<SubtitlePreferences>) => {
    setSubtitlePrefs((prev) => {
      const merged: SubtitlePreferences = {
        enabled: prev?.enabled ?? true,
        preferredLanguage: prev?.preferredLanguage ?? "en",
        fontSize: prev?.fontSize ?? 14,
        bgOpacity: prev?.bgOpacity ?? 0.55,
        outlineThickness: prev?.outlineThickness ?? 2,
        fontFamily: prev?.fontFamily ?? "default",
        timeOffset: prev?.timeOffset ?? 0,
        ...patch,
      };
      const next: SubtitlePreferences = { ...merged, timeOffset: clampSubtitleOffset(merged.timeOffset) };
      void saveSubtitlePreferences(next).catch(() => {});
      return next;
    });
  }, []);

  useEffect(() => {
    if (!source?.subtitles?.length || !subtitlePrefs) { parsedCuesRef.current = []; setActiveSubtitles([]); return; }
    const preferred = matchSubtitleTrack(source.subtitles, subtitlePrefs.preferredLanguage) ?? source.subtitles[0];
    if (!preferred?.url) { parsedCuesRef.current = []; setActiveSubtitles([]); return; }
    const urlFormat = detectSubtitleFormat(preferred.url);
    const directHeaders = nativePlaybackHeaders(playbackHeaders);
    const proxiedUrl = anirakuProxyUrl(preferred.url, directHeaders);
    let cancelled = false;
    const fetchText = (target: string, requestHeaders?: Record<string, string>) =>
      fetch(target, requestHeaders ? { headers: { ...requestHeaders, Accept: "*/*" } } : undefined).then((r) => {
        if (!r.ok) throw new Error(`subtitle ${r.status}`);
        return r.text();
      });
    // PROXY-ONLY (operator policy): subtitles ride the Aniraku proxy with
    // the browser identity, like every other remote byte. Offline bundles
    // hand over file:// tracks — read them straight from disk.
    let body: Promise<string>;
    if (preferred.url.startsWith("file://")) {
      try { body = new File(preferred.url).text(); } catch (cause) { body = Promise.reject(cause); }
    } else {
      body = fetchText(proxiedUrl, anirakuProxyRequestHeaders());
    }
    void body.then((text) => {
        if (cancelled || !text.trim()) {
          if (!cancelled) { parsedCuesRef.current = []; setActiveSubtitles([]); }
          return;
        }
        const format = urlFormat ?? detectSubtitleFormatFromContent(text);
        const parsed = parseSubtitle(text, format);
        if (cancelled) return;
        parsedCuesRef.current = parsed.cues;
        setActiveSubtitles(findActiveCues(parsed.cues, currentTimeRef.current - subtitleOffsetRef.current));
      }).catch(() => { if (!cancelled) { parsedCuesRef.current = []; setActiveSubtitles([]); } });
    return () => { cancelled = true; };
  }, [source?.url, source?.subtitles, subtitlePrefs?.preferredLanguage, playbackHeaders]);

  // Positive offset = subs appear later (evaluate an earlier cue time),
  // negative = subs appear earlier. Re-selects immediately when it changes
  // so a paused player shows the shift without waiting for the next tick.
  const subtitleTimeOffset = clampSubtitleOffset(subtitlePrefs?.timeOffset ?? 0);
  useEffect(() => {
    if (parsedCuesRef.current.length) {
      setActiveSubtitles(findActiveCues(parsedCuesRef.current, currentTime - subtitleTimeOffset));
    } else if (currentTimeRef.current !== currentTime) {
      // Keep ref in sync even before cues load.
    }
  }, [currentTime, subtitleTimeOffset]);

  // ── Effects ──
  useEffect(() => {
    let active = true;
    const resolve = async () => {
      const entry = await findOfflineDownloadForPlayback(animeId, episode, language).catch(() => null);
      if (!active) return;
      if (entry && entry.language !== language) setLanguage(entry.language);
      setOfflineDownload(entry);
      // Launched from the Downloads hub play button: mount the saved copy
      // immediately and keep every online fetch out of the offline flow.
      if (entry && wantsOfflinePlayback && !sourceMounted.current) mountOfflineCopy(entry);
    };
    void resolve();
    return () => { active = false; };
  }, [animeId, episode, language, wantsOfflinePlayback]);

  // LIVE download completion: when the download for THIS episode finishes,
  // re-resolve the offline entry (the rail icon turns green instantly) and
  // tell the user — no app restart or back-and-forth needed.
  const downloadQueue = useDownloadQueue();
  const completedForThisEpisode = downloadQueue.find((job) => job.animeId === animeId && job.episode === episode && job.language === language && job.state === "done");
  useEffect(() => {
    if (!completedForThisEpisode) return;
    let active = true;
    void findOfflineDownload(animeId, episode, language).then((entry) => {
      if (!active || !entry) return;
      setOfflineDownload(entry);
      setDownloadMessage(`EPISODE ${episode} SAVED · TAP THE DOWNLOAD ICON TO WATCH OFFLINE`);
    }).catch(() => {});
  }, [completedForThisEpisode?.id, animeId, episode, language]);

  useEffect(() => {
    if (episodeSearch.trim()) { setEpisodePage(0); return; }
    setEpisodePage(episodePageFor(episode));
  }, [episode, episodeSearch]);

  useEffect(() => {
    lastStablePlaybackTime.current = 0;
    rebufferSeen.current = false;
    intentionalSeekUntil.current = 0;
    initialHistoryResumeApplied.current = false;
    setLiveHeight(null);
  }, [source?.url, sourceRevision]);

  useEffect(() => {
    const reportedTime = currentTime;
    const intentionalSeek = Date.now() < intentionalSeekUntil.current;
    if (buffering) rebufferSeen.current = true;
    if (shouldHoldRebufferWatermark({ lastStableTime: lastStablePlaybackTime.current, reportedTime, wasBuffering: rebufferSeen.current, playbackStarted: sourceStarted.current, intentionalSeek })) return;
    if (intentionalSeek || reportedTime >= lastStablePlaybackTime.current - 0.05) {
      lastStablePlaybackTime.current = reportedTime;
      if (!buffering) rebufferSeen.current = false;
    }
  }, [buffering, currentTime]);

  useEffect(() => { skipSegmentsRef.current = skipSegments; }, [skipSegments]);

  const applySkipSegments = useCallback((incoming: SkipSegments) => {
    setSkipSegments((current) => mergeSkipSegments(current, incoming));
  }, []);

  const clearEpisodePlayback = useCallback(() => {
    videoRef.current?.pause();
    setStream(null);
    setSource(null);
    setEmbedSource(null);
    setLastPlayerError(null);
    markedComplete.current = false;
    setUseSourceProxy(false);
    setPlaybackHeaders(undefined);
    setSkipSegments({ intro: null, outro: null });
    blockedProviders.current.clear();
    refreshAttempted.current.clear();
    variantTokenRefreshAttempted.current = null;
    sourceStarted.current = false;
    sourceFirstFrame.current = false;
    sourceMounted.current = false;
    sourceFailureHandled.current = null;
    lastStablePlaybackTime.current = 0;
    rebufferSeen.current = false;
    intentionalSeekUntil.current = 0;
    pendingResume.current = null;
    remountSeek.current = null;
    setResumePosition(null);
  }, []);

  const handleProviderBlocked = useCallback((reason: RetryReason = "player") => {
    const current = activeProviders[serverIndex];
    if (!current) return;
    // Failover remounts the player on a new source — stash the position so
    // the next onLoad re-seeks instead of restarting at 0:00 (no-op at
    // episode start, where history resume still owns the seek).
    stashRemountSeek();
    // Retry honesty: the same provider is re-fetched ONCE with refresh:true;
    // afterwards we move to the next unblocked provider. The same dead URL
    // is never looped without the refresh flag (see shouldRefreshSameProvider).
    if (shouldRefreshSameProvider(reason, refreshAttempted.current.has(current.id))) {
      refreshAttempted.current.add(current.id);
      forceRefresh.current = true;
      sourceStarted.current = false;
      sourceFirstFrame.current = false;
      sourceMounted.current = false;
      sourceFailureHandled.current = null;
      setLoadingStream(true);
      setRefreshNonce((value) => value + 1);
      return;
    }
    // No direct / proxy sources from this provider — try the next server.
    blockedProviders.current.add(current.id);
    const next = activeProviders.findIndex((p, i) => i !== serverIndex && !blockedProviders.current.has(p.id));
    if (next >= 0) {
      sourceStarted.current = false;
      sourceFirstFrame.current = false;
      sourceMounted.current = false;
      sourceFailureHandled.current = null;
      setLoadingStream(true);
      setServerIndex(next);
      return;
    }
    // ALL servers exhausted — mount the first verified embed, if any.
    if (!embedSource) {
      // Check both the stream response (which has enriched sources) and the
      // provider's initial sources from getServers (which may already carry
      // embed sources from the backend).
      const embedCandidates = embedSources(stream ?? { sources: current.sources ?? [] });
      const fallbackEmbed = embedCandidates[0] ?? embedSources({ sources: current.sources ?? [] })[0];
      if (fallbackEmbed) {
        videoRef.current?.pause();
        sourceStarted.current = false;
        sourceFirstFrame.current = false;
        sourceFailureHandled.current = null;
        setSource(null);
        setEmbedSource(fallbackEmbed);
        setLoadingStream(false);
        setActivePanel(null);
        return;
      }
    }
    setLoadingStream(false);
    setError(
      isHentai
        ? "This title plays via embedded player only. No embed source responded — try again shortly."
        : "We don't have a working stream for this episode right now.",
    );
  }, [activeProviders, serverIndex, embedSource, stream, isHentai]);

  const handleProviderBlockedRef = useRef(handleProviderBlocked);
  useEffect(() => { handleProviderBlockedRef.current = handleProviderBlocked; }, [handleProviderBlocked]);

  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem("aniraku.watch.preferences").then((stored) => {
      if (!active || !stored) return;
      try {
        const preferences = JSON.parse(stored) as WatchPreferences;
        if (typeof preferences.speed === "number" && [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].includes(preferences.speed)) setSpeed(preferences.speed);
        if (typeof preferences.autoPlayNext === "boolean") setAutoPlayNext(preferences.autoPlayNext);
      } catch { /* ignore malformed */ }
    }).catch(() => {}).finally(() => { if (active) setPreferencesReady(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!preferencesReady) return;
      void AsyncStorage.setItem("aniraku.watch.preferences", JSON.stringify({ speed, autoPlayNext })).catch(() => {});
  }, [preferencesReady, speed, autoPlayNext]);

  // ── Server discovery ──
  useEffect(() => {
    // Offline launches (Downloads-hub play) never touch the online flow —
    // the saved copy mounts from the offline effect below. NO clearing here:
    // this effect re-runs when the episode/anime queries RESOLVE (i.e. when
    // the network is up), and clearEpisodePlayback() used to wipe the
    // already-mounted bundle — offline playback died exactly when Wi-Fi or
    // mobile data was on, and only "worked" in airplane mode because the
    // queries never resolved and never re-ran this effect.
    if (wantsOfflinePlayback) {
      setProviders({ sub: [], dub: [] });
      setLoadingServers(false);
      setLoadingStream(false);
      setError(null);
      return;
    }
    let cancelled = false;
    clearEpisodePlayback();
    setProviders({ sub: [], dub: [] });
    setLanguage("sub");
    setServerIndex(0);
    setLoadingServers(true);
    setServerAttempt(0);
    setLoadingStream(false);
    setError(null);
    if (episodeQuery.isPending || animeQuery.isPending) return;
    if (futureRelease) { setLoadingServers(false); setError(FUTURE_RELEASE_MESSAGE); return; }
    if (invalidEpisode) { setLoadingServers(false); setError(`Episode ${episode} is not available.`); return; }

    // Cold backend scrapes (hentai / heavy titles) often return empty on the
    // first hits while providers spin up — poll with backoff the way the
    // website does instead of erroring after one quick retry.
    const SERVER_RETRY_DELAYS_MS = [2000, 5000, 10000];
    const fetchServers = async (attempt: number) => {
      setServerAttempt(attempt + 1);
      // Language-based track: skip fetching servers for a language that has
      // zero episodes for this anime (avoids wasted backend hits).
      const track = await getLanguageTrackCached(animeId).catch(() => null);
      // track.count = number of episodes that exist for that language
      // (e.g. { sub: 10, dub: 8 } → dub only on episodes 1–8). Skip fetching
      // servers for a language when the current episode is beyond its count.
      const wantSub = track === null || (track.sub ?? 0) >= episode;
      const wantDub = track === null || (track.dub ?? 0) >= episode;
      const [subs, dubs] = await Promise.all([
        (wantSub ? getServers(animeId, episode, "sub") : Promise.resolve([] as Server[])).catch(() => [] as Server[]),
        (wantDub ? getServers(animeId, episode, "dub") : Promise.resolve([] as Server[])).catch(() => [] as Server[]),
      ]);
      if (cancelled) return;
      if (!subs.length && !dubs.length && attempt < SERVER_RETRY_DELAYS_MS.length) {
        await new Promise((resolve) => setTimeout(resolve, SERVER_RETRY_DELAYS_MS[attempt]));
        if (cancelled) return;
        return fetchServers(attempt + 1);
      }
      setProviders({ sub: subs, dub: dubs });
      setLoadingServers(false);
      // Auto-select: preferred language > available language
      const langKey = `aniraku.lang.${animeId}`;
      const preferred = await AsyncStorage.getItem(langKey).catch(() => null) as Language | null;
      if (cancelled) return;
      if (preferred === "dub" && dubs.length) { setLanguage("dub"); }
      else if (preferred === "sub" && subs.length) { setLanguage("sub"); }
      else if (!subs.length && dubs.length) { setLanguage("dub"); }
      // Embed-only catalog (hentai): point the player at the first server
      // that actually carries an embed so it mounts on the first pass.
      const hasNativeInitial = (list: Server[]) => list.some((item) => {
        const initial = { sources: item.sources ?? [] };
        return directSources(initial).length > 0 || proxySources(initial).length > 0;
      });
      const hasEmbedInitial = (item: Server) => embedSources({ sources: item.sources ?? [] }).length > 0;
      if ((subs.length > 0 || dubs.length > 0) && !hasNativeInitial(subs) && !hasNativeInitial(dubs)) {
        const subIdx = subs.findIndex(hasEmbedInitial);
        const dubIdx = dubs.findIndex(hasEmbedInitial);
        if (subIdx >= 0 && (preferred !== "dub" || dubIdx < 0)) { setLanguage("sub"); setServerIndex(subIdx); }
        else if (dubIdx >= 0) { setLanguage("dub"); setServerIndex(dubIdx); }
      }
      // Providers come from the backend only — no fixed fallback names. When
      // it lists nothing (hentai tags often list zero servers), the honest
      // error below stands and no phantom rows ever appear.
      else if (!subs.length && !dubs.length) { setError("We don't have streaming for this episode."); }
    };
    void fetchServers(0);
    return () => { cancelled = true; };
  }, [animeId, animeQuery.isPending, canonicalEpisodes.length, clearEpisodePlayback, episode, episodeQuery.isPending, futureRelease, invalidEpisode]);

  // ── Stream loading ──
  useEffect(() => {
    if (wantsOfflinePlayback) return;
    if (futureRelease || !activeProvider) return;
    let cancelled = false;
    const providerId = activeProvider.id;
    activeProviderId.current = providerId;
    const initial: StreamResponse = { sources: activeProvider.sources ?? [], headers: activeProvider.headers };
    const initialDirect = directSources(initial);
    const initialProxies = proxySources(initial);
    const initialEmbeds = embedSources(initial);
    // Capture mount state at effect start to avoid stale reads across async boundary
    const alreadyMounted = sourceMounted.current;
    const forceThisRequest = forceRefresh.current;
    forceRefresh.current = false;
    const hasInitial = initialDirect.length > 0 || initialProxies.length > 0;
    const preferEmbed = shouldPreferEmbed({
      isHentai,
      directCount: initialDirect.length,
      proxyCount: initialProxies.length,
      embedCount: initialEmbeds.length,
    });

    // Embed-only catalog (hentai): mount the first embed and skip the native
    // network round trip entirely — the website plays these the same way.
    if (embedOnlyCatalog && !forceThisRequest && initialEmbeds.length > 0 && !alreadyMounted) {
      setError(null);
      setStream(initial);
      setPlaybackHeaders(activeProvider.headers);
      sourceMounted.current = true;
      setSource(null);
      setEmbedSource(initialEmbeds[0]);
      setSourceRevision((v) => v + 1);
      applySkipSegments(providerSkipSegments(initial));
      setLoadingStream(false);
      return () => { cancelled = true; };
    }

    setError(null);
    // Embed mounts immediately only for Hentai. For normal titles the embed
    // player is the last resort after ALL servers return null, so a
    // native-less first provider must not stick an embed before other
    // servers are even tried.
    const mountEmbedImmediately = preferEmbed && initialEmbeds.length > 0 && isHentai;
    if ((hasInitial || mountEmbedImmediately) && !alreadyMounted && !forceThisRequest) {
      setStream(initial);
      setPlaybackHeaders(activeProvider.headers);
      // Direct → proxy → embed fallback (embed immediately for Hentai only)
      if (mountEmbedImmediately) {
        sourceMounted.current = true;
        setSource(null);
        setEmbedSource(initialEmbeds[0]);
        setSourceRevision((v) => v + 1);
      } else if (initialDirect.length) {
        sourceMounted.current = true;
        setSource(initialDirect[0]);
        setUseSourceProxy(false);
        setSourceRevision((v) => v + 1);
      } else if (initialProxies.length) {
        sourceMounted.current = true;
        setSource(initialProxies[0]);
        setUseSourceProxy(true);
        setSourceRevision((v) => v + 1);
      }
      applySkipSegments(providerSkipSegments(initial));
      setLoadingStream(false);
    } else if (!hasInitial && !mountEmbedImmediately) {
      setLoadingStream(true);
    }

    // Cache is keyed by provider identity + language + episode (see
    // streamCacheKey in lib/watch-engine): a sub stream must never be
    // reused for a dub request, nor Momo's for Niko's.
    const cacheKey = streamCacheKey(activeProvider, episode, language);
    const cached = streamCache.current.get(cacheKey);
    if (!forceThisRequest && cached && Date.now() - cached.savedAt < STREAM_CACHE_TTL_MS) {
      const cachedDirect = directSources(cached.data);
      const cachedProxies = proxySources(cached.data);
      const cachedEmbeds = embedSources(cached.data);
      const preferCachedEmbed = shouldPreferEmbed({
        isHentai,
        directCount: cachedDirect.length,
        proxyCount: cachedProxies.length,
        embedCount: cachedEmbeds.length,
      });
      const mountCachedEmbed = preferCachedEmbed && cachedEmbeds.length > 0 && isHentai;
      if (!alreadyMounted && (cachedDirect.length || cachedProxies.length || mountCachedEmbed)) {
        setStream(cached.data);
        setPlaybackHeaders(cached.data.headers ?? activeProvider.headers);
        // Embed from cache mounts only for Hentai. For normal titles the next
        // server is tried first via handleProviderBlocked.
        if (mountCachedEmbed) {
          sourceMounted.current = true;
          setSource(null);
          setEmbedSource(cachedEmbeds[0]);
          setSourceRevision((v) => v + 1);
        } else if (cachedDirect.length) {
          sourceMounted.current = true;
          setSource(cachedDirect[0]);
          setUseSourceProxy(false);
          setSourceRevision((v) => v + 1);
        } else if (cachedProxies.length) {
          sourceMounted.current = true;
          setSource(cachedProxies[0]);
          setUseSourceProxy(true);
          setSourceRevision((v) => v + 1);
        }
        applySkipSegments(providerSkipSegments(cached.data));
        setLoadingStream(false);
      }
    }

    void getStream({ animeId, episode, provider: activeProvider.provider, lang: language, refresh: forceThisRequest })
      .then((response) => {
        if (cancelled || activeProviderId.current !== providerId) return;
        const refreshedDirect = directSources(response);
        const refreshedProxies = proxySources(response);
        const refreshedEmbeds = embedSources(response);
        const hasNative = refreshedDirect.length > 0 || refreshedProxies.length > 0;
        if (!hasNative) {
          // No direct/proxy from this provider — cache the response so
          // handleProviderBlocked can read embed sources from `stream`.
          streamCache.current.set(cacheKey, { savedAt: Date.now(), data: response });
          setStream(response);
          setPlaybackHeaders(response.headers ?? activeProvider.headers);
          applySkipSegments(providerSkipSegments(response));
          // Hentai / embed-only catalogs mount the embed straight away instead
          // of burning refresh + rotation rounds on a heavy backend.
          if ((isHentai || embedOnlyCatalog) && refreshedEmbeds.length > 0 && shouldMountReplacementSource(sourceMounted.current, forceThisRequest)) {
            sourceMounted.current = true;
            setSource(null);
            setEmbedSource(refreshedEmbeds[0]);
            setSourceRevision((v) => v + 1);
            setLoadingStream(false);
            return;
          }
          handleProviderBlockedRef.current("stream");
          return;
        }
        streamCache.current.set(cacheKey, { savedAt: Date.now(), data: response });
        setStream(response);
        applySkipSegments(providerSkipSegments(response));
        if (shouldMountReplacementSource(sourceMounted.current, forceThisRequest)) {
          sourceMounted.current = true;
          setPlaybackHeaders(response.headers ?? activeProvider.headers);
          if (refreshedDirect.length) {
            setSource(refreshedDirect[0]);
            setUseSourceProxy(false);
          } else {
            setSource(refreshedProxies[0]);
            setUseSourceProxy(true);
          }
          setSourceRevision((v) => v + 1);
        }
        setLoadingStream(false);
      })
      .catch(() => {
        if (cancelled || activeProviderId.current !== providerId) return;
        if (!hasInitial || forceThisRequest) handleProviderBlockedRef.current("stream");
      });
    return () => { cancelled = true; };
  }, [activeProvider, animeId, applySkipSegments, embedOnlyCatalog, episode, futureRelease, isHentai, language, refreshNonce]);

  // ── Source loading with direct → proxy fallback ──
  // Offline saved copies never touch the stream path: no watchdog, no
  // proxy, no headers. Local files either load or surface a player error;
  // failing over to a network server would be the wrong next step.
  useEffect(() => {
    if (!source || isOfflinePlaybackSource(source)) return;
    sourceFailureHandled.current = null;
    sourceStarted.current = false;
    sourceFirstFrame.current = false;
    const attempt = ++sourceAttempt.current;
    // Video source: try direct, proxy already handled by useSourceProxy state
    const watchdog = setTimeout(() => {
      if (sourceAttempt.current !== attempt || sourceStarted.current) return;
      if (shouldRetryProxiedSourceAfterDirect(useSourceProxy, sourceStarted.current)) {
        setUseSourceProxy(true);
        setSourceRevision((v) => v + 1);
        return;
      }
      handleProviderBlockedRef.current("startup");
    }, STARTUP_WATCHDOG_MS);
    return () => clearTimeout(watchdog);
  }, [source?.url, sourceRevision, useSourceProxy]);

  useEffect(() => {
    const sourceUrl = source?.url ?? null;
    if (adaptiveCapSourceUrl.current !== sourceUrl) {
      adaptiveCapSourceUrl.current = sourceUrl;
      if (adaptiveBitrateCap !== null) setAdaptiveBitrateCap(null);
      return;
    }
  }, [adaptiveBitrateCap, source]);

  // Embeds had no startup watchdog — a dead embed page spun forever. If the
  // WebView never finishes loading, fall through to the next server.
  const embedReadyRef = useRef(false);
  useEffect(() => {
    if (!embedSource || source) return;
    embedReadyRef.current = false;
    const timer = setTimeout(() => {
      if (!embedReadyRef.current) handleProviderBlockedRef.current("startup");
    }, 15_000);
    return () => clearTimeout(timer);
  }, [embedSource, source]);

  useEffect(() => {
    if (hasConfirmedPlaybackStart({ isPlaying, currentTime, firstFrameRendered: sourceFirstFrame.current })) sourceStarted.current = true;
    const pendingPosition = pendingResume.current;
    if (shouldApplyInitialHistoryResume({
      currentTime, hasPendingResume: isResumablePosition(pendingPosition),
      isPlaying, resumeAppliedForSource: initialHistoryResumeApplied.current, status: playerStatus,
    })) {
      initialHistoryResumeApplied.current = true;
      videoRef.current?.seek(pendingPosition!);
      pendingResume.current = null;
      setResumePosition(null);
    }
  }, [currentTime, isPlaying, playerStatus]);

  useEffect(() => {
    if (playerStatus !== "error" || !source?.url || sourceFailureHandled.current === source.url) return;
    // Offline files stay offline: surface the player error, never proxy or
    // fail over to a network server.
    if (isOfflinePlaybackSource(source)) {
      sourceFailureHandled.current = source.url;
      setLoadingStream(false);
      setError("The saved copy could not play. Remove it and download again.");
      return;
    }
    if (!useSourceProxy) { setUseSourceProxy(true); setSourceRevision((v) => v + 1); return; }
    sourceFailureHandled.current = source.url;
    handleProviderBlockedRef.current("player");
  }, [source?.url, playerStatus, useSourceProxy]);

  // ── Skip segments (AniSkip) ──
  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const resolveMalId = async () => {
      const metadataMalId = getKnownMalId(animeQuery.data);
      if (metadataMalId) return metadataMalId;
      const cacheKey = `aniraku-watch-mal:${animeId}`;
      const stored = await AsyncStorage.getItem(cacheKey).catch(() => null);
      const cached = Number(stored);
      if (Number.isFinite(cached) && cached > 0) return cached;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          const resolved = await getMalIdByAnimeId(animeId);
          if (resolved) { void AsyncStorage.setItem(cacheKey, String(resolved)).catch(() => {}); return resolved; }
        } catch {}
        await new Promise((resolve) => setTimeout(resolve, 1_500 * (attempt + 1)));
      }
      return null;
    };
    void resolveMalId().then(async (malId) => {
      if (!malId || cancelled) return;
      const key = skipCacheKey(malId, episode);
      const stored = await AsyncStorage.getItem(key).catch(() => null);
      if (stored) {
        const cached = JSON.parse(stored) as { savedAt?: number; segments?: SkipSegments | null };
        if (cached.savedAt && Date.now() - cached.savedAt < SKIP_CACHE_TTL_MS) {
          if (!cancelled && cached.segments) applySkipSegments(cached.segments);
          if (!cancelled) setSkipFetchStatus(resolveSkipFetchStatus({ fromCache: true }));
          return;
        }
      }
      const timeout = setTimeout(() => controller.abort(), ANISKIP_TIMEOUT_MS);
      // Pass the real runtime when known — episodeLength=0 makes AniSkip miss
      // entries it would otherwise return (then 404, handled below).
      const runtime = duration > 0 ? Math.round(duration) : 0;
      let timedOut = false;
      try {
        const response = await fetch(`https://api.aniskip.com/v2/skip-times/${malId}/${episode}?types%5B%5D=op&types%5B%5D=ed&episodeLength=${runtime}`, { headers: { Accept: "application/json" }, signal: controller.signal, cache: "no-store" });
        clearTimeout(timeout);
        if (!response.ok) {
          void AsyncStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), segments: null })).catch(() => {});
          if (!cancelled) setSkipFetchStatus(resolveSkipFetchStatus({ ok: true, hasSegments: false }));
          return;
        }
        const segments = normalizeAniSkipSegments(await response.json());
        if (cancelled) return;
        applySkipSegments(segments);
        if (!cancelled) setSkipFetchStatus(resolveSkipFetchStatus({ ok: true, hasSegments: Boolean(segments.intro || segments.outro) }));
        void AsyncStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), segments: segments.intro || segments.outro ? segments : null })).catch(() => {});
      } catch (cause) {
        clearTimeout(timeout);
        timedOut = cause instanceof Error && cause.name === "AbortError";
        void AsyncStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), segments: null })).catch(() => {});
        if (!cancelled) setSkipFetchStatus(resolveSkipFetchStatus({ timedOut, ok: false }));
      }
    }).catch(() => { if (!cancelled) setSkipFetchStatus(resolveSkipFetchStatus({ ok: false })); });
    return () => { cancelled = true; controller.abort(); };
  }, [animeId, animeQuery.data, applySkipSegments, duration, episode]);

  // ── History resume ──
  // Conflict rule (Track 4): prefer max(local, server), not last-write. A
  // device that kept watching offline must not lose its lead to an older
  // server row, and vice versa.
  useEffect(() => {
    if (!history.history.isSuccess) return;
    const historyKey = `${animeId}:${episode}`;
    if (historyResumeRequestedFor.current === historyKey) return;
    historyResumeRequestedFor.current = historyKey;
    setResumePosition(null);
    pendingResume.current = null;
    const serverEntry = history.history.data?.find((item) => item.anime_id === animeId && item.episode_number === episode);
    const server = serverEntry ? { progress: serverEntry.progress, duration: serverEntry.duration } : null;
    void AsyncStorage.getItem(`aniraku-watch-local:${animeId}:${episode}`).then((stored) => {
      let local: { progress: number; duration: number } | null = null;
      if (stored) {
        try {
          const parsed = JSON.parse(stored) as { progress?: number; duration?: number };
          if (Number.isFinite(parsed.progress) && Number.isFinite(parsed.duration)) {
            local = { progress: Number(parsed.progress), duration: Number(parsed.duration) };
          }
        } catch { /* ignore malformed */ }
      }
      const best = resolveHistoryResume(local, server);
      if (best !== null) {
        pendingResume.current = best;
        setResumePosition(best);
      }
    }).catch(() => {
      const best = resolveHistoryResume(null, server);
      if (best !== null) {
        pendingResume.current = best;
        setResumePosition(best);
      }
    });
  }, [animeId, episode, history.history.data, history.history.isSuccess]);

  // Local resume fallback for logged-out users (Anilab parity).
  useEffect(() => {
    if (auth.user || !Number.isFinite(animeId) || animeId <= 0) return;
    const historyKey = `local:${animeId}:${episode}`;
    if (historyResumeRequestedFor.current === historyKey) return;
    historyResumeRequestedFor.current = historyKey;
    void AsyncStorage.getItem(`aniraku-watch-local:${animeId}:${episode}`).then((stored) => {
      if (!stored) return;
      try {
        const parsed = JSON.parse(stored) as { progress?: number; duration?: number };
        const progress = Number(parsed.progress);
        const total = Number(parsed.duration);
        if (Number.isFinite(progress) && progress > RESUME_MIN_TIME && Number.isFinite(total) && progress < total - 10) {
          pendingResume.current = progress;
          setResumePosition(progress);
        }
      } catch {}
    }).catch(() => {});
  }, [animeId, auth.user, episode]);

  // Anonymous progress is also remembered locally while watching.
  useEffect(() => {
    if (auth.user || !source || currentTime < 1 || duration <= 0 || currentTime - lastHistorySync.current < 60) return;
    lastHistorySync.current = currentTime;
    void AsyncStorage.setItem(`aniraku-watch-local:${animeId}:${episode}`, JSON.stringify({ progress: currentTime, duration, savedAt: Date.now() })).catch(() => {});
  }, [animeId, auth.user, currentTime, duration, episode, source]);

  // ── History sync ──
  // 60s cadence (matching the provider-sync throttle pattern): each save is
  // 2-3 Supabase round trips + a full-table invalidation refetch + an
  // AsyncStorage rewrite — a 10s cadence re-ran that storm continuously
  // while watching.
  useEffect(() => {
    if (!auth.user || !source || currentTime < 1 || duration <= 0 || currentTime - lastHistorySync.current < 60) return;
    lastHistorySync.current = currentTime;
    history.save.mutate({ animeId, animeTitle: title, animeImage: image || null, episode, episodeTitle: selectedEpisode?.title || null, episodeThumbnail: selectedEpisode?.thumbnail || null, progress: currentTime, duration, totalEpisodes: filteredEpisodes.length || undefined });
  }, [animeId, auth.user, currentTime, duration, episode, filteredEpisodes.length, history.save, image, selectedEpisode?.title, selectedEpisode?.thumbnail, source, title]);

  useEffect(() => {
    if (!auth.user || !source || currentTime < 1 || duration <= 0 || providerSync.connected.length === 0 || currentTime - lastProviderSync.current < 90) return;
    lastProviderSync.current = currentTime;
    providerSync.pushProgress.mutate({ animeId, episode, progress: Math.floor(currentTime), status: "watching" });
  }, [animeId, auth.user, currentTime, duration, episode, providerSync.connected.length, providerSync.pushProgress, source]);

  // Sleep countdown owned by the screen so it survives settings close. The
  // boolean deps keep a single interval alive instead of recreating it per tick.
  const sleepIdle = sleepRemaining === null;
  const sleepDone = sleepRemaining === 0;
  useEffect(() => {
    if (sleepIdle || sleepDone) {
      if (sleepDone && !sleepFired.current) {
        sleepFired.current = true;
        setIsPlaying(false);
        videoRef.current?.pause();
      }
      return;
    }
    sleepFired.current = false;
    const id = setInterval(() => {
      setSleepRemaining((prev) => (prev === null || prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(id);
  }, [sleepIdle, sleepDone]);

  // 90% auto-mark-as-completed (Anilab parity): exiting at 95% without
  // reaching onEnd previously recorded nothing.
  useEffect(() => {
    if (!source || duration <= 0 || currentTime <= 0 || markedComplete.current) return;
    if (currentTime / duration < 0.9) return;
    markedComplete.current = true;
    if (auth.user) {
      history.save.mutate({ animeId, animeTitle: title, animeImage: image || null, episode, episodeTitle: selectedEpisode?.title || null, episodeThumbnail: selectedEpisode?.thumbnail || null, progress: currentTime, duration, totalEpisodes: filteredEpisodes.length || undefined });
      if (providerSync.connected.length) providerSync.pushProgress.mutate({ animeId, episode, progress: Math.floor(currentTime), status: "completed" });
    } else {
      void AsyncStorage.setItem(`aniraku-watch-local:${animeId}:${episode}`, JSON.stringify({ progress: currentTime, duration, completed: true, savedAt: Date.now() })).catch(() => {});
    }
  }, [animeId, auth.user, currentTime, duration, episode, filteredEpisodes.length, history.save, image, providerSync.connected.length, providerSync.pushProgress, selectedEpisode?.thumbnail, selectedEpisode?.title, source, title]);

  // ── Video source URL ──
  // Backend stream URLs are already proxied (/api/v1/proxy?...). Those must
  // play as-is — re-wrapping yields a proxy-of-proxy URL the backend rejects
  // with 403 ("proxy target not allowed") → Exo BAD_HTTP_STATUS.
  // ── PROXY-ONLY PLAYBACK (operator decision) ──
  // Provider CDNs 403 direct device fetches (non-browser TLS fingerprints),
  // so every remote source mounts through the Aniraku proxy — the same
  // policy the website's player has always used. Provider upstream headers
  // travel in the proxy URL's `headers` param; the player itself presents
  // the browser identity to api.aniraku.tech.
  const videoSourceUri = useMemo(() => {
    if (!source) return undefined;
    if (source.url.startsWith("file://") || source.url.startsWith("content://")) return source.url;
    if (isAnirakuProxyUrl(source.url)) return anirakuProxyUrl(source.url, nativePlaybackHeaders(playbackHeaders));
    const directHeaders = nativePlaybackHeaders(playbackHeaders);
    return anirakuProxyUrl(source.url, directHeaders);
  }, [source?.url, playbackHeaders]);

  const videoSourceHeaders = useMemo(() => {
    if (!source || source.url.startsWith("file://") || source.url.startsWith("content://")) return nativePlaybackHeaders(playbackHeaders);
    return anirakuProxyRequestHeaders();
  }, [source?.url, playbackHeaders]);

  // ── Parallel segment pool (native twin of the website's hlsPrefetch) ──
  // Transparent inside ExoPlayer's DataSource: the mount below is untouched.
  // begin()/end() bracket a session; a player error while pooled demotes the
  // source to stock playback for the rest of its life (worst case = stock).
  const [poolActive, setPoolActive] = useState(false);
  const [poolBlocked, setPoolBlocked] = useState<Set<string>>(() => new Set());
  /** Bumped on pool demotion: the mounted URI is unchanged, so the Video
   *  remount needs a key change to physically reload without the pool. */
  const [poolMountNonce, setPoolMountNonce] = useState(0);
  const poolEligible = useMemo(
    () => Boolean(videoSourceUri)
      && !poolBlocked.has(source?.url ?? "")
      && isSegmentPoolEligible({ source }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [videoSourceUri, poolBlocked, source?.url, source?.type, source?.mime, source?.verification, source?.Verification],
  );
  useEffect(() => {
    if (!poolEligible) {
      streamPoolNative.end();
      setPoolActive(false);
      return;
    }
    streamPoolNative.begin();
    setPoolActive(true);
    return () => streamPoolNative.end();
  }, [poolEligible, videoSourceUri]);

  // ── Quality from the provider's Auto URL ──
  // Fetch the manifest the player is actually using and enumerate its real
  // renditions: HLS variant playlists mount by URL; DASH representations
  // become bitrate caps. Picking one mounts that rendition; Auto remounts the
  // master. A remembered per-server quality re-applies itself once here.
  //
  // Cache audit: the effect re-runs only on scalar scope signals (master URL,
  // provider id, episode, language, refresh, proxy/headers content). Object
  // identity churn and settings-sheet opens change none of those, so the
  // master is never re-fetched from them — the held menu or the per-master
  // cache entry answers instead.
  const qualitySourceUrl = source?.url ?? null;
  const qualitySourceType = source?.type ?? null;
  const qualityHeadersKey = JSON.stringify(playbackHeaders ?? null);
  const qualityProviderId = activeProvider?.id ?? null;
  useEffect(() => {
    const current = sourceMirrorRef.current;
    const currentUrl = current?.url ?? null;
    if (!current || !currentUrl) {
      setParsedQualityOptions(null);
      setParsedQualityNote(null);
      parsedOptionsRef.current = null;
      parsedVariantsRef.current = null;
      return;
    }
    // An offline bundle mounts as local HLS — the streaming variant menu does
    // not apply, and re-applying a held menu would let one chip tap silently
    // switch offline playback back to the network.
    if (currentUrl.startsWith("file://")) {
      setParsedQualityOptions(null);
      setParsedQualityNote(null);
      parsedOptionsRef.current = null;
      parsedVariantsRef.current = null;
      return;
    }
    const playbackType = getPlaybackType({ url: currentUrl, type: current?.type ?? undefined } as StreamSource);
    if (playbackType !== "hls" && playbackType !== "dash") {
      setParsedQualityOptions(null);
      setParsedQualityNote(null);
      parsedOptionsRef.current = null;
      parsedVariantsRef.current = null;
      return;
    }

    // Master identity: Auto mounts the master itself; a mounted variant
    // reuses the master key captured at parse time (variant URLs rot faster
    // than masters, so they are never used as fetch keys).
    const masterPlaybackUri = hlsVariantsCacheKey(isAutoQuality(current) ? videoSourceUri : parsedOptionsRef.current?.key);
    if (!masterPlaybackUri) {
      const held = parsedOptionsRef.current;
      if (held && !isAutoQuality(current) && held.options.some((option) => option.source?.url === currentUrl)) {
        setParsedQualityOptions(held.options);
        return;
      }
      setParsedQualityOptions(null);
      setParsedQualityNote(null);
      parsedOptionsRef.current = null;
      parsedVariantsRef.current = null;
      return;
    }

    // Invalidate on scope rotation only: same scope (e.g. settings opened)
    // reuses the held menu / cache without a fetch; a rotated scope on the
    // same master drops the stale parse so the refresh below re-resolves.
    const nextScope: VariantsCacheScope = { masterUrl: masterPlaybackUri, providerId: qualityProviderId, episode, refreshNonce };
    const prevScope = variantsScopeRef.current;
    variantsScopeRef.current = nextScope;
    if (prevScope && !shouldRefetchVariants(prevScope, nextScope)) {
      const held = parsedOptionsRef.current;
      if (held && held.key === masterPlaybackUri) { setParsedQualityOptions(held.options); return; }
      const cached = hlsVariantsCache.current.get(masterPlaybackUri);
      if (cached) {
        setParsedQualityOptions(cached.options);
        parsedOptionsRef.current = { key: masterPlaybackUri, options: cached.options };
        parsedVariantsRef.current = { key: masterPlaybackUri, variants: cached.variants };
        return;
      }
    } else if (prevScope && (prevScope.masterUrl ?? null) === (nextScope.masterUrl ?? null)) {
      hlsVariantsCache.current.delete(masterPlaybackUri);
      parsedOptionsRef.current = null;
      parsedVariantsRef.current = null;
    }

    // A parsed variant is currently mounted — keep its menu alive.
    const held = parsedOptionsRef.current;
    if (!isAutoQuality(current) && held && held.key === masterPlaybackUri && held.options.some((option) => option.source?.url === currentUrl)) {
      setParsedQualityOptions(held.options);
      return;
    }

    const cached = hlsVariantsCache.current.get(masterPlaybackUri);
    if (cached) {
      setParsedQualityOptions(cached.options);
      parsedOptionsRef.current = { key: masterPlaybackUri, options: cached.options };
      parsedVariantsRef.current = { key: masterPlaybackUri, variants: cached.variants };
      return;
    }

    let cancelled = false;
    const directHeaders = nativePlaybackHeaders(playbackHeadersMirrorRef.current);
    const proxied = useSourceProxy || isAnirakuProxyUrl(currentUrl) || isAnirakuProxyUrl(masterPlaybackUri);
    const providerId = qualityProviderId;
    const activeSource = current;
    const applyRemembered = async (options: WatchQualityOption[], variants: HlsVariant[]) => {
      const remembered = providerId ? (await readProviderQualityMap())[providerId] : undefined;
      if (cancelled) return;
      if (remembered) {
        setParsedQualityNote(`${remembered} · saved for this server`);
        const match = options.find((option) => option.requestQuality === remembered);
        const applyKey = `${providerId}:${remembered}`;
        if (match?.source && autoQualityAppliedFor.current !== applyKey) {
          autoQualityAppliedFor.current = applyKey;
          setParsedQualityOptions(options);
          parsedOptionsRef.current = { key: masterPlaybackUri, options };
          parsedVariantsRef.current = { key: masterPlaybackUri, variants };
          // Route through the option selector so audio-preserving rows apply
          // their rendition pin (not just the source swap).
          void selectQualityOptionRef.current(match);
          return;
        }
      } else {
        setParsedQualityNote(null);
      }
      setParsedQualityOptions(options);
      parsedOptionsRef.current = { key: masterPlaybackUri, options };
      parsedVariantsRef.current = { key: masterPlaybackUri, variants };
    };

    fetch(masterPlaybackUri, proxied
      ? { headers: { ...anirakuProxyRequestHeaders(), Accept: "*/*" } }
      : directHeaders ? { headers: { ...directHeaders, Accept: "*/*" } } : undefined)
      .then((response) => {
        if (!response.ok) throw new Error(`manifest ${response.status}`);
        return response.text();
      })
      .then(async (text) => {
        if (cancelled) return;
        let variants = playbackType === "dash"
          ? parseDashRepresentations(text)
          : parseHlsMasterVariants(text, originalStreamUrl(masterPlaybackUri));
        // Single-rendition masters and providers that serve a bare media
        // playlist have no variant menu — but they ARE downloadable: expose
        // the media playlist itself to the download pipeline.
        if (playbackType === "hls" && variants.length === 0 && /#EXTINF/i.test(text)) {
          variants = [{ height: 0, bandwidth: 0, url: masterPlaybackUri }];
        }
        // Separate-audio renditions ride along: download rows for variants
        // that advertise an AUDIO group carry the audio playlist URL so the
        // saved bundle keeps sound.
        const audioRenditions = playbackType === "hls" ? parseHlsAudioRenditions(text, originalStreamUrl(masterPlaybackUri)) : undefined;
        // Audio-preserving quality menu: on masters with a separate audio
        // group, a mounted variant URL would play silent, so variant rows
        // mount the master and pin the height via resolution selection.
        const masterMountUrl = audioRenditions && audioRenditions.size > 0
          ? (proxied ? anirakuProxyUrl(masterPlaybackUri, directHeaders) : masterPlaybackUri)
          : null;
        const options = playbackType === "dash"
          ? buildDashQualityOptions(activeSource, variants)
          : buildHlsQualityOptions(activeSource, variants, { proxied, headers: directHeaders, masterMountUrl });
        if (!options.length && !(playbackType === "hls" && variants.length >= 1)) { setParsedQualityOptions(null); parsedOptionsRef.current = null; parsedVariantsRef.current = null; return; }
        hlsVariantsCache.current.set(masterPlaybackUri, { options, variants, audioRenditions });
        if (options.length) await applyRemembered(options, variants);
        else { setParsedQualityOptions(null); parsedOptionsRef.current = null; }
      })
      .catch(() => { if (!cancelled) { setParsedQualityOptions(null); parsedOptionsRef.current = null; parsedVariantsRef.current = null; } });
    return () => { cancelled = true; };
  }, [qualitySourceUrl, qualitySourceType, videoSourceUri, useSourceProxy, qualityHeadersKey, qualityProviderId, episode, language, refreshNonce]);

  const videoContentType = useMemo(() => {
    if (!source) return undefined;
    const t = getPlaybackType(source);
    return t === "hls" ? "m3u8" : t === "dash" ? "mpd" : undefined;
  }, [source?.url]);

  // INFO panel "Format": the playback classification, not the raw type field
  // (a progressive MP4 with no type label used to be misreported as "HLS").
  const sourceFormatLabel = useMemo(() => {
    if (!source) return "HLS";
    const kind = getPlaybackType(source);
    if (kind === "hls") return "HLS";
    if (kind === "dash") return "DASH";
    if (kind === "embed") return "EMBED";
    return source.type?.toUpperCase() || "MP4";
  }, [source?.url, source?.type, source?.mime]);

  // Real ExoPlayer LoadControl — replaces the old "120s reserve / 20s cushion"
  // claims with actual buffering behavior on the shipped player.
  const videoBufferConfig = useMemo(() => ({
    minBufferMs: 15_000,
    maxBufferMs: 120_000,
    bufferForPlaybackMs: 2_500,
    bufferForPlaybackAfterRebufferMs: 5_000,
  }), []);

  // ── Actions ──
  const selectLanguage = (next: Language) => {
    if (!providers[next].length || next === language) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    // Save per-anime language preference
    void AsyncStorage.setItem(`aniraku.lang.${animeId}`, next).catch(() => {});
    // Server-switch preserves position (Track 4): stash via the tested
    // resolveResumeOnSwitch helper so sub↔dub keeps the seek target.
    const stashed = resolveResumeOnSwitch(currentTime, duration);
    if (stashed !== null) pendingResume.current = stashed;
    videoRef.current?.pause();
    blockedProviders.current.clear();
    refreshAttempted.current.clear();
    variantTokenRefreshAttempted.current = null;
    sourceStarted.current = false;
    sourceFirstFrame.current = false;
    sourceMounted.current = false;
    markedComplete.current = false;
    sourceFailureHandled.current = null;
    activeProviderId.current = null;
    setStream(null);
    setSource(null);
    setEmbedSource(null);
    setLastPlayerError(null);
    setUseSourceProxy(false);
    setPlaybackHeaders(undefined);
    setLoadingStream(true);
    setLanguage(next);
    setServerIndex(0);
    setError(null);
  };

  const selectServer = (index: number) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    // Server-switch preserves position (Track 4): stash via the tested
    // resolveResumeOnSwitch helper so the new source re-seeks here.
    const stashed = resolveResumeOnSwitch(currentTime, duration);
    if (stashed !== null) pendingResume.current = stashed;
    // Reset the mount flag or the new provider's stream resolves but never
    // mounts (permanent spinner) — this stalled every manual server switch.
    sourceStarted.current = false;
    sourceFirstFrame.current = false;
    sourceMounted.current = false;
    markedComplete.current = false;
    sourceFailureHandled.current = null;
    variantTokenRefreshAttempted.current = null;
    videoRef.current?.pause();
    setSource(null);
    setEmbedSource(null);
    setLastPlayerError(null);
    setUseSourceProxy(false);
    setAdaptiveBitrateCap(null);
    setLoadingStream(true);
    setActivePanel(null);
    if (index === serverIndex) {
      forceRefresh.current = true;
      setRefreshNonce((v) => v + 1);
    } else {
      setServerIndex(index);
    }
    setError(null);
  };

  const selectQuality = (next: StreamSource) => {
    // Quality switch preserves position too: the variant playlist starts at
    // 0, so stash the current time for the resume effect to re-apply.
    const stashed = resolveResumeOnSwitch(currentTime, duration);
    if (stashed !== null) {
      pendingResume.current = stashed;
      initialHistoryResumeApplied.current = false;
    }
    sourceMounted.current = true;
    setAdaptiveBitrateCap(null);
    // Any direct-source mount starts un-pinned; the audio-preserving cap
    // path re-applies its pin right after this call when it applies.
    setVideoTrackSelection(null);
    setEmbedSource(null);
    setSource(next);
    setUseSourceProxy(isProxySource(next));
    setSourceRevision((v) => v + 1);
    setPlaybackHeaders(stream?.headers ?? activeProvider?.headers);
    setRequestedQuality(isAutoQuality(next) ? "auto" : next.quality || "auto");
    setActivePanel(null);
    // Remember manual quality per server; picking Auto (or a saved offline
    // copy) clears it. The parse effect re-applies it on the next Auto mount.
    const rememberedLabel = (next.quality || "").split("·")[0].trim().toLowerCase();
    const persistable = rememberedLabel && rememberedLabel !== "auto" && !/saved/i.test(next.quality || "") ? rememberedLabel : null;
    void rememberProviderQuality(activeProvider?.id, persistable);
  };
  const selectQualityRef = useRef(selectQuality);
  selectQualityRef.current = selectQuality;

  const selectAdaptiveQuality = async (choice: WatchQualityOption) => {
    if (!activeProvider || !source) return;
    if (choice.isAdaptiveCap) {
      if (!isAutoQuality(source)) return;
      setAdaptiveBitrateCap(choice.maxVideoBitrate ?? null);
      setRequestedQuality("auto");
      setActivePanel(null);
      return;
    }
    if (choice.source) {
      // Audio-preserving pick: mount the MASTER (never the bare variant —
      // it would drop the separate audio group) and pin the rendition height
      // through the player's resolution selection.
      if (choice.resolutionCap && choice.resolutionCap > 0) {
        const masterUrl = choice.source.url;
        if (sourceMirrorRef.current?.url === masterUrl) {
          // Master already mounted — the pin applies live, no remount.
          setVideoTrackSelection({ type: SelectedVideoTrackType.RESOLUTION, value: choice.resolutionCap });
          setRequestedQuality(choice.requestQuality);
          const rememberedLabel = choice.requestQuality.toLowerCase();
          void rememberProviderQuality(activeProvider?.id, rememberedLabel !== "auto" ? rememberedLabel : null);
          setActivePanel(null);
          return;
        }
        // The remount bumps sourceRevision; the nonce marks THIS revision as
        // a cap mount so the reset effect keeps the pin.
        capMountNonce.current = sourceRevision + 1;
        selectQuality(choice.source);
        setVideoTrackSelection({ type: SelectedVideoTrackType.RESOLUTION, value: choice.resolutionCap });
        return;
      }
      setVideoTrackSelection(null);
      selectQuality(choice.source);
      return;
    }
    if (choice.requestQuality === "auto" && isAutoQuality(source)) { setRequestedQuality("auto"); setActivePanel(null); return; }
    try {
      setLoadingStream(true);
      const response = await getStream({ animeId, episode, provider: activeProvider.provider, lang: language, quality: choice.requestQuality });
      const replacement = nativeSources(response)[0];
      if (!replacement) throw new Error("This provider did not return that quality.");
      setStream(response);
      applySkipSegments(providerSkipSegments(response));
      setPlaybackHeaders(response.headers ?? activeProvider.headers);
      setRequestedQuality(choice.requestQuality);
      selectQuality(replacement);
    } catch (cause) {
      setDownloadMessage(cause instanceof Error ? cause.message : "The quality could not be changed.");
      setLoadingStream(false);
    }
  };
  const selectQualityOptionRef = useRef(selectAdaptiveQuality);
  selectQualityOptionRef.current = selectAdaptiveQuality;

  // Token-expiry guard: a mounted variant URL 403s with a rotted embedded
  // timestamp → refresh the master once and re-resolve the same height before
  // failing over to the next server. Variant URLs rot faster than masters, so
  // a failover without this step burns a healthy provider. The
  // single-refresh flag lives on the mounted URL itself: a fresh token means
  // a fresh URL, which earns its own single attempt — no loops possible.
  const refreshVariantFromMaster = async () => {
    const stale = sourceMirrorRef.current;
    const staleUrl = stale?.url ?? null;
    const masterKey = parsedOptionsRef.current?.key ?? null;
    if (!stale || !staleUrl || !masterKey) { handleProviderBlockedRef.current("player"); return; }
    try {
      const directHeaders = nativePlaybackHeaders(playbackHeadersMirrorRef.current);
      const proxied = useSourceProxy || isAnirakuProxyUrl(staleUrl) || isAnirakuProxyUrl(masterKey);
      const response = await fetch(masterKey, proxied
        ? { headers: { ...anirakuProxyRequestHeaders(), Accept: "*/*" } }
        : directHeaders ? { headers: { ...directHeaders, Accept: "*/*" } } : undefined);
      if (!response.ok) throw new Error(`manifest ${response.status}`);
      const text = await response.text();
      const variants = parseHlsMasterVariants(text, originalStreamUrl(masterKey));
      if (!variants.length) throw new Error("empty variants");
      const wantedHeight = Number.parseInt(String(stale.quality ?? ""), 10);
      const targetCdn = (Number.isFinite(wantedHeight) ? variantUrlForHeight(variants, wantedHeight) : null) ?? variants[0]?.url ?? null;
      if (!targetCdn) throw new Error("no variant");
      const freshOptions = buildHlsQualityOptions(stale, variants, { proxied, headers: directHeaders });
      if (freshOptions.length) {
        hlsVariantsCache.current.set(masterKey, { options: freshOptions, variants, audioRenditions: parseHlsAudioRenditions(text, originalStreamUrl(masterKey)) });
        setParsedQualityOptions(freshOptions);
        parsedOptionsRef.current = { key: masterKey, options: freshOptions };
        parsedVariantsRef.current = { key: masterKey, variants };
      }
      sourceMounted.current = true;
      sourceFailureHandled.current = null;
      setSource({ ...stale, url: proxied ? anirakuProxyUrl(targetCdn, directHeaders) : targetCdn });
      setSourceRevision((value) => value + 1);
    } catch {
      handleProviderBlockedRef.current("player");
    }
  };

  const markIntentionalSeek = (target?: number) => {
    intentionalSeekUntil.current = Date.now() + 1_500;
    if (typeof target === "number" && Number.isFinite(target)) lastStablePlaybackTime.current = target;
  };

  // Every error path that remounts <Video> (pool demotion, proxy retry,
  // variant refresh, provider failover) must stash the intended position
  // first — remountSeek is applied once in onLoad. Without this the
  // remounted player restarted the episode at 0:00 (e.g. a far seek whose
  // segment failed through the proxy while buffering).
  const stashRemountSeek = () => {
    const target = resolveRemountSeekPosition({
      stableTime: lastStablePlaybackTime.current,
      reportedTime: currentTimeRef.current,
      intentionalSeekActive: Date.now() < intentionalSeekUntil.current,
    });
    if (target !== null) remountSeek.current = target;
  };

  const seekBy = useCallback((seconds: number) => {
    const next = Math.max(0, Math.min(duration, currentTime + seconds));
    markIntentionalSeek(next);
    videoRef.current?.seek(next);
    setCurrentTime(next);
  }, [currentTime, duration]);

  const seekTo = useCallback((targetSeconds: number) => {
    if (duration > 0) {
      const target = Math.max(0, Math.min(duration, targetSeconds));
      markIntentionalSeek(target);
      videoRef.current?.seek(target);
    } else {
      markIntentionalSeek(Math.max(0, targetSeconds));
      videoRef.current?.seek(Math.max(0, targetSeconds));
    }
  }, [duration]);

  const handleVideoProgress = useCallback((data: OnProgressData) => {
    currentTimeRef.current = data.currentTime;
    playableDurationRef.current = data.playableDuration;
    // While PiP is active the system owns the frame — refs keep tracking and
    // state flushes once, on exit, instead of re-rendering per tick.
    if (pipActiveRef.current) return;
    setCurrentTime(data.currentTime);
    setPlayableDuration(data.playableDuration);
  }, []);

  const handleVideoTracks = useCallback((event: { videoTracks?: { height?: number; selected?: boolean }[] }) => {
    const tracks = event?.videoTracks ?? [];
    setVideoTracks(tracks);
    const height = liveRenditionHeight(tracks);
    if (height) setLiveHeight(height);
  }, []);

  const handleBandwidthUpdate = useCallback((event: { height?: number }) => {
    const height = Math.round(Number(event?.height));
    if (Number.isFinite(height) && height > 0) setLiveHeight(height);
  }, []);
  // th3-anime style hold-for-2x. The video renders
  // `rate={is2xSeeking ? 2.0 : speed}`, so the hold only flips that flag.
  // Mutating `speed` here used to persist 2x into the saved speed
  // preference when the app died mid-hold, and left stale closures when
  // the speed state didn't change (hold started at 2x → release never
  // restored → 2x stuck).
  const beginHoldSpeed = useCallback(() => {
    is2xSeekingRef.current = true;
    setIs2xSeeking(true);
  }, []);
  const stopHoldSpeed = useCallback(() => {
    if (!is2xSeekingRef.current) return;
    is2xSeekingRef.current = false;
    setIs2xSeeking(false);
  }, []);

  // ── PanResponder gesture handler — zoned state machine ──
  // One zone map for every gesture (EDGE_ZONE) so they can never disagree:
  //   outer-left  (x < 35%)  → vertical swipe = brightness · double-tap = -10s
  //   outer-right (x > 65%)  → vertical swipe = volume     · double-tap = +10s
  //   center      (35–65%)   → hold still 550ms = 2x · double-tap = play/pause
  // Modes are exclusive: pending → swiping | holding | released-as-tap. Moving
  // cancels holding, holding ignores swipes, taps require <14px movement
  // (the 2x arm tolerates wobble up to HOLD_DRIFT_PX before it cancels).
  type GestureMode = "idle" | "pending" | "swiping" | "holding" | "scrubbing";
  type GestureZone = "left" | "center" | "right";
  const gestureModeRef = useRef<GestureMode>("idle");
  const gestureStartX = useRef(0);
  const gestureStartY = useRef(0);
  const gestureStartTime = useRef(0);
  const gestureZoneRef = useRef<GestureZone>("center");
  const lastTapRef = useRef<{ time: number; x: number } | null>(null);
  const singleTapTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentBrightnessVal = useRef(0.5);
  const currentVolumeVal = useRef(1.0);

  const zoneForX = (x: number): GestureZone => playerGestureZone(
    x,
    // Actual stage width, not the window: tablets/landscape/fullscreen can
    // letterbox the player, and window width put the zones in the wrong place.
    stageWidthRef.current || Dimensions.get("window").width || 1,
  );

  const seekZoneForX = (x: number): "left" | "center" | "right" => zoneForX(x);

  const cancelLongPress = () => {
    if (longPressTimeout.current) { clearTimeout(longPressTimeout.current); longPressTimeout.current = null; }
  };

  useEffect(() => {
    return () => {
      if (singleTapTimeout.current) clearTimeout(singleTapTimeout.current);
      if (longPressTimeout.current) clearTimeout(longPressTimeout.current);
      if (skipHoldTimer.current) clearTimeout(skipHoldTimer.current);
      if (unlockArmTimer.current) clearTimeout(unlockArmTimer.current);
      if (tapCountTimer.current) clearTimeout(tapCountTimer.current);
      if (holdSeekTimeout.current) clearTimeout(holdSeekTimeout.current);
      if (hudHideTimer.current) clearTimeout(hudHideTimer.current);
      pendingMultiSeekRef.current = null;
    };
  }, []);

  const triggerDoubleTapAnimation = useCallback((side: "left" | "right", seconds = 10) => {
    const gen = ++doubleTapGen.current;
    setDoubleTapSide(side);
    setDoubleTapSeconds(seconds);
    doubleTapAnim.stopAnimation();
    doubleTapAnim.setValue(1);
    Animated.timing(doubleTapAnim, { toValue: 0, duration: 600, useNativeDriver: Platform.OS !== "web" }).start(() => {
      if (doubleTapGen.current === gen) setDoubleTapSide(null);
    });
  }, [doubleTapAnim]);

  const seekRelative = useCallback((deltaSeconds: number) => {
    // Before onLoad the duration is unknown — skip rather than seeking against
    // a fake 999999s ceiling (it poked state and could jump an unloaded video).
    if (duration <= 0) return;
    setCurrentTime((curr) => {
      const next = Math.max(0, Math.min(duration, curr + deltaSeconds));
      markIntentionalSeek(next);
      videoRef.current?.seek(next);
      return next;
    });
  }, [duration, markIntentionalSeek]);

  const seekRelativeRef = useRef(seekRelative);
  useEffect(() => { seekRelativeRef.current = seekRelative; }, [seekRelative]);
  const flashRef = useRef(triggerDoubleTapAnimation);
  useEffect(() => { flashRef.current = triggerDoubleTapAnimation; }, [triggerDoubleTapAnimation]);

  const clearSkipHold = useCallback(() => {
    if (skipHoldTimer.current) { clearTimeout(skipHoldTimer.current); skipHoldTimer.current = null; }
    skipHoldSide.current = null;
  }, []);

  const armSkipHold = useCallback((side: "left" | "right", seconds = 10) => {
    clearSkipHold();
    skipHoldSide.current = side;
    const delta = side === "left" ? -seconds : seconds;
    const tick = () => {
      if (!skipHoldSide.current) return;
      seekRelativeRef.current(delta);
      flashRef.current(side, seconds);
      skipHoldTimer.current = setTimeout(tick, SKIP_HOLD_MS);
    };
    skipHoldTimer.current = setTimeout(tick, SKIP_HOLD_MS);
  }, [clearSkipHold]);

  // Swipes/holds must not leave a half-finished tap chain behind (a stale
  // tap #1 + count let the NEXT tap fire an accidental double/triple seek).
  const resetTapChain = useCallback(() => {
    tapCountRef.current = 0;
    chainSeekAppliedRef.current = null;
    lastTapRef.current = null;
    if (tapCountTimer.current) { clearTimeout(tapCountTimer.current); tapCountTimer.current = null; }
  }, []);

  // One tracked timer for the gesture HUDs. Raw setTimeouts used to overlap:
  // a hide armed by swipe A could clear swipe B's HUD mid-gesture, and a
  // terminate/unmount left the HUD stuck on screen.
  const cancelHudHide = useCallback(() => {
    if (hudHideTimer.current) { clearTimeout(hudHideTimer.current); hudHideTimer.current = null; }
  }, []);
  const scheduleHudHide = useCallback(() => {
    cancelHudHide();
    hudHideTimer.current = setTimeout(() => {
      hudHideTimer.current = null;
      setVolumeHud(null);
      setBrightnessHud(null);
      setSeekHud(null);
    }, 800);
  }, [cancelHudHide]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !playerLocked,
        onMoveShouldSetPanResponder: () => !playerLocked,

        onPanResponderGrant: (_evt, gesture) => {
          if (playerLocked) { gestureModeRef.current = "idle"; return; }
          const now = Date.now();
          gestureStartX.current = gesture.x0;
          gestureStartY.current = gesture.y0;
          gestureStartTime.current = now;
          gestureStartTimeRef.current = currentTimeRef.current;
          seekTargetRef.current = null;
          setSeekHud(null);
          gestureZoneRef.current = zoneForX(gesture.x0);
          currentBrightnessVal.current = brightnessRef.current;
          currentVolumeVal.current = volumeRef.current;
          doubleTapTouch.current = false;
          cancelLongPress();
          cancelHudHide(); // a hide pending from the last gesture must not clear THIS one's HUD
          // Stale multi-tap state from a previous gesture must never leak in.
          if (holdSeekTimeout.current) { clearTimeout(holdSeekTimeout.current); holdSeekTimeout.current = null; }
          holdSeekFiredRef.current = false;
          pendingMultiSeekRef.current = null;

          // Fires the pending jump when a 2nd/3rd touch is HELD: the jump
          // lands once, then the skip loop keeps ticking while held.
          const fireHeldSeek = (side: "left" | "right", tickSeconds: number) => {
            if (gestureModeRef.current !== "pending") return;
            holdSeekFiredRef.current = true;
            const pending = pendingMultiSeekRef.current;
            if (pending && pending.side === side && pending.seconds > 0) {
              pendingMultiSeekRef.current = null;
              const delta = side === "left" ? -pending.seconds : pending.seconds;
              seekRelativeRef.current(delta);
              flashRef.current(side, pending.seconds);
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
              const already = chainSeekAppliedRef.current?.side === side ? chainSeekAppliedRef.current.seconds : 0;
              chainSeekAppliedRef.current = { side, seconds: already + pending.seconds };
            }
            armSkipHold(side, tickSeconds);
          };
          const armHoldSeek = (side: "left" | "right", tickSeconds: number) => {
            if (holdSeekTimeout.current) clearTimeout(holdSeekTimeout.current);
            holdSeekTimeout.current = setTimeout(() => fireHeldSeek(side, tickSeconds), HOLD_SEEK_MS);
          };

          const prior = lastTapRef.current;
          const isFollowUp = Boolean(prior && (now - prior.time) < TAP_WINDOW_MS && Math.abs(gesture.x0 - prior.x) < 80 && tapCountRef.current > 0);

          if (isFollowUp) {
            // Second tap down kills the pending single-tap toggle immediately —
            // otherwise controls flash on every double-tap.
            if (singleTapTimeout.current) { clearTimeout(singleTapTimeout.current); singleTapTimeout.current = null; }
            if (tapCountTimer.current) clearTimeout(tapCountTimer.current);
            tapCountRef.current += 1;
            const zone = seekZoneForX(gesture.x0);

            if (zone === "center") {
              // Center multi-tap = play/pause. The 2nd tap toggles; a 3rd is
              // already answered so it only resets the chain. Keeping lastTap
              // alive after the 2nd tap is what lets that 3rd tap land in the
              // same chain (nulling it made a triple-tap toggle TWICE).
              const isTriple = tapCountRef.current >= 3;
              lastTapRef.current = isTriple ? null : { time: now, x: gesture.x0 };
              if (isTriple) tapCountRef.current = 0;
              if (tapCountTimer.current) clearTimeout(tapCountTimer.current);
              tapCountTimer.current = setTimeout(() => { tapCountRef.current = 0; chainSeekAppliedRef.current = null; }, TAP_WINDOW_MS);
              doubleTapTouch.current = true;
              gestureModeRef.current = "pending";
              if (!isTriple) {
                setIsPlaying((p) => !p);
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              }
              return;
            }

            if (tapCountRef.current >= 3) {
              // ── Triple tap: land exactly on the labeled totals (-20s left /
              // +30s right), minus whatever this chain already applied when
              // the 2nd touch released. Executes on release; a hold keeps
              // skipping while the finger stays down. ──
              const total = zone === "left" ? 20 : 30;
              const applied = chainSeekAppliedRef.current?.side === zone ? chainSeekAppliedRef.current.seconds : 0;
              lastTapRef.current = null;
              tapCountRef.current = 0;
              doubleTapTouch.current = true;
              gestureModeRef.current = "pending";
              pendingMultiSeekRef.current = { side: zone, seconds: Math.max(0, total - applied) };
              armHoldSeek(zone, 10);
              tapCountTimer.current = setTimeout(() => { tapCountRef.current = 0; chainSeekAppliedRef.current = null; }, TAP_WINDOW_MS);
              return;
            }

            // ── Double tap: ±10s on RELEASE (never on touch-down, so taps
            // meant to toggle controls can't trigger a seek), hold to keep
            // skipping while the finger stays down. ──
            doubleTapTouch.current = true;
            gestureModeRef.current = "pending";
            pendingMultiSeekRef.current = { side: zone, seconds: 10 };
            armHoldSeek(zone, 10);
            tapCountTimer.current = setTimeout(() => { tapCountRef.current = 0; chainSeekAppliedRef.current = null; }, TAP_WINDOW_MS);
            return;
          }

          // ── First touch: this IS tap #1 — enter PENDING, arm center-only
          // long-press for 2x. Outer zones never arm 2x — a brightness/volume
          // swipe can never trigger speed, and a center hold can never touch
          // brightness.
          chainSeekAppliedRef.current = null;
          if (singleTapTimeout.current) { clearTimeout(singleTapTimeout.current); singleTapTimeout.current = null; }
          tapCountRef.current = 1;
          gestureModeRef.current = "pending";
          if (gestureZoneRef.current === "center") {
            longPressTimeout.current = setTimeout(() => {
              if (gestureModeRef.current !== "pending") return;
              gestureModeRef.current = "holding";
              beginHoldSpeed();
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
            }, LONG_PRESS_MS);
          }
        },

        onPanResponderMove: (_evt, gesture) => {
          if (playerLocked || gestureModeRef.current === "idle") return;
          const mode = gestureModeRef.current;
          const absDx = Math.abs(gesture.dx);
          const absDy = Math.abs(gesture.dy);
          const drift = Math.max(absDx, absDy);

          // Any real move kills a pending multi-tap seek — a swipe must never
          // jump. The 2x arm gets more slack: normal finger wobble crossed the
          // 14px tap slop and silently cancelled holds (hold never engaged).
          const cancelHoldSeek = () => {
            if (holdSeekTimeout.current) { clearTimeout(holdSeekTimeout.current); holdSeekTimeout.current = null; }
            pendingMultiSeekRef.current = null;
          };
          if (mode === "pending" && drift > TAP_SLOP_PX) cancelHoldSeek();
          if (mode === "pending" && drift > HOLD_DRIFT_PX) cancelLongPress();
          if (mode === "holding" && drift > HOLD_DRIFT_PX) {
            gestureModeRef.current = "idle";
            stopHoldSpeed();
            clearSkipHold();
            resetTapChain(); // a cancelled hold must not leave tap #1 behind
            return;
          }

          // Horizontal drag = scrub. This used to cancel into "idle", which
          // made the most natural player gesture do nothing at all.
          if (mode === "pending" && absDx > SWIPE_ACTIVATE_PX && absDx > absDy * SWIPE_DIRECTION_RATIO) {
            gestureModeRef.current = "scrubbing";
            cancelLongPress();
            cancelHoldSeek();
            stopHoldSpeed();
            clearSkipHold();
            resetTapChain();
            if (singleTapTimeout.current) { clearTimeout(singleTapTimeout.current); singleTapTimeout.current = null; }
            const target = seekTargetForDrag(
              gestureStartTimeRef.current,
              gesture.dx,
              stageWidthRef.current || Dimensions.get("window").width || 1,
              durationRef.current,
            );
            seekTargetRef.current = target;
            setSeekHud((prev) => prev && prev.target === target ? prev : { target, delta: target - gestureStartTimeRef.current });
            cancelHudHide();
            return;
          }

          if (mode === "pending") {
            const startZone = gestureZoneRef.current;
            const verticalDominant = absDy > SWIPE_ACTIVATE_PX && absDy > absDx * SWIPE_DIRECTION_RATIO;
            if (!verticalDominant) return;
            if (startZone === "center") return;
            gestureModeRef.current = "swiping";
            cancelLongPress();
            cancelHoldSeek();
            stopHoldSpeed();
            clearSkipHold();
          }

          if (gestureModeRef.current === "scrubbing") {
            const target = seekTargetForDrag(
              gestureStartTimeRef.current,
              gesture.dx,
              stageWidthRef.current || Dimensions.get("window").width || 1,
              durationRef.current,
            );
            seekTargetRef.current = target;
            setSeekHud((prev) => prev && prev.target === target ? prev : { target, delta: target - gestureStartTimeRef.current });
            return;
          }

          if (gestureModeRef.current === "swiping") {
            const startZone = gestureZoneRef.current;
            if (startZone === "center") return;
            // Calmer mapping: activation slop is discounted and the HUD
            // snaps to 5% steps, so a casual swipe no longer races the bar.
            const delta = levelDeltaForSwipe(gesture.dy, SWIPE_ACTIVATE_PX, 320);
            const snapToStep = snapLevel;
            if (startZone === "left") {
              const newBrightness = snapToStep(currentBrightnessVal.current + delta);
              if (newBrightness !== brightnessRef.current) {
                brightnessRef.current = newBrightness;
                setBrightness(newBrightness);
                if (Platform.OS !== "web") Brightness.setBrightnessAsync(newBrightness).catch(() => {});
              }
              setBrightnessHud(Math.round(newBrightness * 100));
            } else {
              const newVol = snapToStep(currentVolumeVal.current + delta);
              if (newVol !== volumeRef.current) {
                volumeRef.current = newVol;
                setVolume(newVol);
              }
              // A volume swipe is an explicit "I want sound" action: leaving
              // the mute flag on made the HUD move while playback stayed silent.
              if (newVol > 0 && mutedRef.current) {
                mutedRef.current = false;
                setMuted(false);
              }
              setVolumeHud(Math.round(newVol * 100));
            }
          }
        },

        onPanResponderRelease: (_evt, gesture) => {
          const mode = gestureModeRef.current;
          gestureModeRef.current = "idle";
          cancelLongPress();

          if (mode === "scrubbing") {
            const target = seekTargetRef.current;
            seekTargetRef.current = null;
            if (target !== null && Number.isFinite(target) && durationRef.current > 0) {
              markIntentionalSeek(target);
              videoRef.current?.seek(target);
              setCurrentTime(target);
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            }
            scheduleHudHide();
            return;
          }

          if (mode === "holding" || mode === "swiping") {
            stopHoldSpeed();
            clearSkipHold();
            resetTapChain(); // a swipe/hold must never leave tap #1 behind
            scheduleHudHide();
            return;
          }
          if (mode !== "pending") return;

          // ── Multi-tap release: fire the pending jump (double ±10s, triple
          // to the labeled totals). Chained seeks always execute — no
          // cooldown — so a fast triple-tap never eats its third jump.
          if (doubleTapTouch.current) {
            doubleTapTouch.current = false;
            const holdFired = holdSeekFiredRef.current;
            holdSeekFiredRef.current = false;
            if (holdSeekTimeout.current) { clearTimeout(holdSeekTimeout.current); holdSeekTimeout.current = null; }
            if (holdFired) {
              // The held touch already jumped + looped; lifting stops the loop.
              clearSkipHold();
              return;
            }
            const pending = pendingMultiSeekRef.current;
            pendingMultiSeekRef.current = null;
            const drifted = Math.abs(gesture.dx) >= TAP_SLOP_PX || Math.abs(gesture.dy) >= TAP_SLOP_PX;
            if (pending && pending.seconds > 0 && !drifted) {
              const delta = pending.side === "left" ? -pending.seconds : pending.seconds;
              seekRelativeRef.current(delta);
              flashRef.current(pending.side, pending.seconds);
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              const already = chainSeekAppliedRef.current?.side === pending.side ? chainSeekAppliedRef.current.seconds : 0;
              chainSeekAppliedRef.current = { side: pending.side, seconds: already + pending.seconds };
              // Window the 3rd tap from THIS release, not the first one.
              lastTapRef.current = { time: Date.now(), x: gestureStartX.current };
              if (tapCountTimer.current) clearTimeout(tapCountTimer.current);
              tapCountTimer.current = setTimeout(() => { tapCountRef.current = 0; chainSeekAppliedRef.current = null; }, TAP_WINDOW_MS);
            } else if (drifted || gestureZoneRef.current !== "center") {
              // Side multi-tap whose pending jump was cancelled by drift, or
              // a drifted center double — break the chain.
              lastTapRef.current = null;
            }
            // A CLEAN center double keeps lastTap: it toggled play/pause on
            // touch-down, so a 3rd tap inside the window lands in this chain
            // (already answered → only resets it) instead of reading as a
            // fresh tap #1 that toggles a second time.
            clearSkipHold();
            return;
          }

          clearSkipHold();

          // Single tap: small movement — toggle controls after the tap window
          // so a 2nd tap can still claim the chain. (The old <400ms "quick
          // lift" guard swallowed deliberate slower taps entirely.)
          if (Math.abs(gesture.dx) < TAP_SLOP_PX && Math.abs(gesture.dy) < TAP_SLOP_PX) {
            const now = Date.now();
            if (singleTapTimeout.current) clearTimeout(singleTapTimeout.current);
            lastTapRef.current = { time: now, x: gestureStartX.current };
            if (tapCountTimer.current) clearTimeout(tapCountTimer.current);
            tapCountTimer.current = setTimeout(() => { tapCountRef.current = 0; chainSeekAppliedRef.current = null; }, TAP_WINDOW_MS);
            // Delayed past the tap window so a follow-up tap can cancel it.
            singleTapTimeout.current = setTimeout(() => {
              const firedAt = Date.now();
              if (firedAt - lastActionTimeRef.current < TAP_ACTION_COOLDOWN_MS) return;
              lastActionTimeRef.current = firedAt;
              setShowControls((prev) => !prev);
              lastTapRef.current = null;
            }, TAP_WINDOW_MS);
          } else {
            lastTapRef.current = null;
          }
        },

        onPanResponderTerminate: () => {
          gestureModeRef.current = "idle";
          cancelLongPress();
          stopHoldSpeed();
          clearSkipHold();
          resetTapChain(); // a system-stolen touch must not seed the next tap chain
          doubleTapTouch.current = false;
          holdSeekFiredRef.current = false;
          if (holdSeekTimeout.current) { clearTimeout(holdSeekTimeout.current); holdSeekTimeout.current = null; }
          pendingMultiSeekRef.current = null;
          seekTargetRef.current = null;
          setSeekHud(null);
          cancelHudHide();
          setVolumeHud(null);
          setBrightnessHud(null);
        },
      }),
    [armSkipHold, beginHoldSpeed, cancelHudHide, clearSkipHold, playerLocked, resetTapChain, scheduleHudHide, stopHoldSpeed, triggerDoubleTapAnimation],
  );

  const skip = (kind: SkipKind) => {
    const target = skipSegments[kind]?.endTime;
    if (target) { markIntentionalSeek(target); videoRef.current?.seek(target); }
  };

  // Retry honesty (Track 4): TRY AGAIN re-fetches the SAME provider once
  // with refresh:true. If that provider already had its one refresh, TRY
  // AGAIN advances to the next unblocked provider instead of looping the
  // same dead URL. SWITCH SERVER always skips the refresh and moves on.
  const retry = () => {
    if (!activeProvider) return;
    if (refreshAttempted.current.has(activeProvider.id)) {
      handleProviderBlockedRef.current("permanent");
      return;
    }
    refreshAttempted.current.add(activeProvider.id);
    blockedProviders.current.delete(activeProvider.id);
    variantTokenRefreshAttempted.current = null;
    forceRefresh.current = true;
    sourceMounted.current = false;
    setEmbedSource(null);
    setLastPlayerError(null);
    setError(null);
    setRefreshNonce((v) => v + 1);
  };

  // In-app download options: parsed HLS variants win (exact rendition with an
  // honest size estimate); without them every distinct downloadable direct
  // source becomes its own row, so a multi-quality progressive episode offers
  // real choices. External backend download pages are gone — in-app or
  // nothing (ADR-004). Options are built at press time so the variants ref is
  // always current.
  const buildDownloadOptions = (): DownloadSheetOption[] => {
    const base = maximumDownloadSource ?? source;
    if (!base) return [];
    const variants = parsedVariantsRef.current?.variants ?? [];
    if (variants.length > 0) {
      // Separate-audio providers: the audio playlist URL rides each variant
      // row so the bundle keeps sound (a video-only save would be silent).
      const audioRenditions = parsedVariantsRef.current ? hlsVariantsCache.current.get(parsedVariantsRef.current.key)?.audioRenditions : undefined;
      return variants.map((variant) => {
        const family = codecFamilyLabel(variant.codecs);
        return {
          key: `hls-${variant.height}`,
          label: variant.height > 0 ? (family ? `${variant.height}p · ${family}` : `${variant.height}p`) : (family ? `ORIGINAL · ${family}` : "ORIGINAL"),
          quality: `${variant.height}p`,
          source: base,
          variantUrl: variant.url,
          bandwidth: variant.bandwidth,
          audioPlaylistUrl: variant.audioGroupId ? audioRenditions?.get(variant.audioGroupId) ?? null : null,
        };
      });
    }
    const byLabel = new Map<string, DownloadSheetOption>();
    for (const item of nativeSources({ sources: stream?.sources ?? activeProvider?.sources ?? [] })) {
      if (!isDownloadableSource(item)) continue;
      const label = isAutoQuality(item) ? "ORIGINAL" : item.quality || "DIRECT";
      const key = label.toLowerCase();
      // nativeSources arrives quality-ranked — first source per label wins.
      if (byLabel.has(key)) continue;
      byLabel.set(key, { key: `direct-${key}`, label, quality: label === "ORIGINAL" ? "ORIGINAL DIRECT" : label, source: item });
    }
    if (byLabel.size > 0) return [...byLabel.values()];
    const matched = selectDownloadSourceForQuality(stream?.sources ?? activeProvider?.sources ?? [], requestedQuality) ?? base;
    const quality = isAutoQuality(matched) ? "ORIGINAL DIRECT" : matched.quality || "DIRECT";
    return [{ key: "direct", label: quality === "ORIGINAL DIRECT" ? "ORIGINAL" : quality, quality, source: matched }];
  };

  const onDownloadPress = async () => {
    if (!APP_CONFIG.downloadsNativeEnabled) {
      setDownloadMessage("DOWNLOADS ARE TEMPORARILY DISABLED IN THIS BUILD");
      return;
    }
    let options = buildDownloadOptions();
    // Press-time variant resolution (what the website's downloader does):
    // when the sheet has no rendition rows — the quality effect never
    // parsed this master — fetch the playlist NOW through the proxy and
    // build rows from it, instead of refusing HLS sources outright.
    const downloadBase = maximumDownloadSource ?? source;
    const hasRenditionRows = options.some((option) => option.variantUrl);
    const baseIsHls = downloadBase && getPlaybackType(downloadBase) === "hls" && !String(downloadBase.url || "").startsWith("file://");
    if ((!hasRenditionRows || !options.length) && baseIsHls && videoSourceUri) {
      try {
        const response = await fetch(videoSourceUri, { headers: anirakuProxyRequestHeaders() });
        if (response.ok) {
          const text = await response.text();
          let variants = parseHlsMasterVariants(text, originalStreamUrl(videoSourceUri));
          if (!variants.length && /#EXTINF/i.test(text)) {
            variants = [{ height: 0, bandwidth: 0, url: videoSourceUri }];
          }
          if (variants.length) {
            const base = downloadBase;
            const audioRenditions = parseHlsAudioRenditions(text, originalStreamUrl(videoSourceUri));
            options = variants.map((variant) => {
              const family = codecFamilyLabel(variant.codecs);
              const label = variant.height > 0 ? (family ? `${variant.height}p · ${family}` : `${variant.height}p`) : (family ? `ORIGINAL · ${family}` : "ORIGINAL");
              return {
                key: `hls-${variant.height}`,
                label,
                quality: variant.height > 0 ? `${variant.height}p` : "ORIGINAL DIRECT",
                source: base,
                variantUrl: variant.url,
                bandwidth: variant.bandwidth,
                audioPlaylistUrl: variant.audioGroupId ? audioRenditions.get(variant.audioGroupId) ?? null : null,
              };
            });
          }
        }
      } catch { /* keep the sync options — worst case the honest refusal stays */ }
    }
    // Embed/DRM/dead sources get the reason up front, not a silent sheet.
    if (!options.length) {
      setDownloadMessage("THIS EPISODE CANNOT BE SAVED FOR OFFLINE VIEWING");
      return;
    }
    setDownloadOptions(options);
    setDownloadSheetOpen(true);
  };

  const onDownloadStarted = (option: DownloadSheetOption) => {
    setDownloadSheetOpen(false);
    setDownloadMessage(`Saving ${option.label} — track it in Downloads.`);
  };

  const onDownloadError = (message: string) => {
    setDownloadMessage(message);
  };

  // "/watch/{id}?ep={n}&download=1" — the episode list's download action lands
  // here and opens the same quality/size sheet once the source is ready.
  const downloadIntent = (Array.isArray(params.download) ? params.download[0] : params.download) === "1";
  const onDownloadPressRef = useRef(onDownloadPress);
  onDownloadPressRef.current = onDownloadPress;
  useEffect(() => {
    if (!downloadIntent || downloadIntentHandled.current || !source) return;
    downloadIntentHandled.current = true;
    if (downloadBlocked) {
      setDownloadMessage("THIS SOURCE CANNOT BE SAVED FOR OFFLINE VIEWING");
      return;
    }
    void onDownloadPressRef.current();
  }, [downloadBlocked, downloadIntent, source]);

  /** SUB/DUB chip label — the number is the SERVER count for the current
   *  episode in that language (the chips sit beside the server picker; the
   *  per-language EPISODE counts the track probe uses stay internal). */
  const languageChipLabel = (item: Language) => {
    const label = item === "sub" ? "SUB" : "DUB";
    if (loadingServers) return `${label} · …`;
    const count = item === "sub" ? providers.sub.length : providers.dub.length;
    return `${label} · ${count}`;
  };

  /** Mounts a saved copy as the active source (shared by the rail button and
   *  the Downloads-hub auto-play so both stay byte-identical). */
  const mountOfflineCopy = (entry: OfflineDownload) => {
    videoRef.current?.pause();
    sourceMounted.current = true;
    setPlaybackHeaders(undefined);
    setUseSourceProxy(false);
    setSource({
      url: entry.uri,
      quality: `${entry.quality} · SAVED`,
      type: "native",
      // Saved bundles keep the fetched subtitle tracks beside the video.
      subtitles: entry.subtitles?.length
        ? entry.subtitles.map((track) => ({ url: track.file, lang: track.lang, label: track.label }))
        : undefined,
    });
    setSourceRevision((v) => v + 1);
    setActivePanel(null);
  };

  const playOffline = () => {
    if (!offlineDownload) return;
    mountOfflineCopy(offlineDownload);
    setDownloadMessage("PLAYING SAVED COPY.");
  };

  const removeDownload = async () => {
    if (!offlineDownload) return;
    await removeOfflineDownload(offlineDownload);
    setOfflineDownload(null);
    setDownloadMessage("SAVED COPY REMOVED.");
  };

  const goToEpisode = useCallback((targetEpisode: number) => {
    if (!canonicalEpisodes.some((item) => item.number === targetEpisode)) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    router.replace({ pathname: "/watch/[id]", params: { id: String(animeId), episode: String(targetEpisode), title, image } } as never);
  }, [animeId, canonicalEpisodes, image, title]);

  const openEpisodeInfo = useCallback((targetEpisode = episode) => {
    const selected = displayEpisodes.find((item) => item.number === targetEpisode);
    router.push({ pathname: "/episode/[id]", params: { id: String(animeId), episode: String(targetEpisode), title, image, episodeTitle: selected?.title || "" } } as never);
  }, [animeId, displayEpisodes, episode, image, title]);

  const { nextKnownEpisode, previousKnownEpisode } = useMemo(() => {
    const next = resolveNextEpisode(episode, canonicalEpisodes) ?? undefined;
    const previous = resolvePrevEpisode(episode, canonicalEpisodes) ?? undefined;
    return { nextKnownEpisode: next, previousKnownEpisode: previous };
  }, [canonicalEpisodes, episode]);

  const nextEpisode = useCallback(() => { if (nextKnownEpisode) goToEpisode(nextKnownEpisode); }, [goToEpisode, nextKnownEpisode]);

  // ── Up-next card: surfaces near the finish line (or at the end). With the
  // auto-play preference OFF it waits indefinitely for the user — PLAY NOW or
  // dismiss. ON runs a 5s countdown that plays the next episode at zero.
  const upNextKey = `${animeId}:${episode}`;
  const nextEpisodeDisplay = nextKnownEpisode ? displayEpisodes.find((item) => item.number === nextKnownEpisode) : undefined;

  const showUpNext = useCallback(() => {
    if (!nextKnownEpisode) return;
    if (upNextShownFor.current === upNextKey) return;
    upNextShownFor.current = upNextKey;
    setUpNextVisible(true);
  }, [nextKnownEpisode, upNextKey]);

  const dismissUpNext = useCallback(() => { setUpNextVisible(false); }, []);

  // Fire action lives in a ref so the countdown effect never restarts just
  // because goToEpisode's identity churned (episode list/title updates).
  const upNextFireRef = useRef<() => void>(() => {});
  upNextFireRef.current = () => {
    setUpNextVisible(false);
    if (nextKnownEpisode) goToEpisode(nextKnownEpisode);
  };

  // ── Auto-play countdown: ticks only while the preference is on, the card
  // is visible and playback is still running. Pause stops it (it re-arms on
  // resume), scrubbing below 85% hides the card and kills it, and Dismiss
  // unmounts the card — all handled by this effect's condition + cleanup.
  useEffect(() => {
    if (!autoPlayNext || !upNextVisible || !source?.url || !nextKnownEpisode || !isPlaying || playerLocked) {
      setUpNextCountdown(null);
      return;
    }
    const startedAt = Date.now();
    setUpNextCountdown(UP_NEXT_AUTOPLAY_SECONDS);
    const timer = setInterval(() => {
      const remaining = UP_NEXT_AUTOPLAY_SECONDS - Math.floor((Date.now() - startedAt) / 1000);
      if (remaining > 0) { setUpNextCountdown(remaining); return; }
      clearInterval(timer);
      setUpNextCountdown(null);
      upNextFireRef.current();
      // 1s cadence: the display is whole seconds, and the countdown state
      // lives on the watch screen — a 250ms tick re-rendered the whole
      // screen 4×/s on top of the playback progress ticks.
    }, 1000);
    return () => clearInterval(timer);
  }, [autoPlayNext, upNextVisible, source?.url, nextKnownEpisode, isPlaying, playerLocked]);

  // ── Report broken source: the confirmation spells out exactly what the
  // report contains, then hands it to the OS share sheet (no account data
  // attached). The server's notifyOwner endpoint is admin-gated, so the
  // client channel is Share — falling back to a prefilled email draft that
  // points at the existing support URL where Share is unavailable.
  const buildSourceReport = useCallback(() => [
    "Aniraku broken source report",
    `Title: ${title}`,
    `Episode: ${episode} (${language === "sub" ? "Subtitled" : "Dubbed"})`,
    `Provider: ${activeProvider?.provider || "unknown"}`,
    `Server: ${activeProvider?.label || "unknown"}`,
    `Route: ${embedSource ? "EMBED" : useSourceProxy ? "PROXY" : "DIRECT"} · ${source?.type?.toUpperCase() || "HLS"}`,
    `Error: ${lastPlayerError || error || "playback failed"}`,
    `Support: ${PATREON_URL}`,
  ].join("\n"), [activeProvider?.label, activeProvider?.provider, embedSource, episode, error, language, lastPlayerError, source?.type, title, useSourceProxy]);

  const reportBrokenSource = useCallback(() => {
    const message = buildSourceReport();
    const summary = [
      `Provider: ${activeProvider?.provider || "unknown"}`,
      `Server: ${activeProvider?.label || "unknown"}`,
      `Language: ${language === "sub" ? "Subtitled" : "Dubbed"}`,
      `Episode: ${episode}`,
      `Error: ${lastPlayerError || error || "playback failed"}`,
    ].join("\n");
    showThemedDialog({
      kicker: "REPORT",
      title: "Report broken source",
      message: `This report includes only:\n\n${summary}\n\nShare it through your usual channels? Nothing else from your account is included.`,
      confirmLabel: "SHARE REPORT",
      cancelLabel: t("player.cancel"),
      onConfirm: () => {
        void Share.share({ title: "Aniraku broken source report", message }).catch(() => {
          void Linking.openURL(`mailto:?subject=${encodeURIComponent("Aniraku broken source report")}&body=${encodeURIComponent(message)}`).catch(() => {});
        });
      },
    });
  }, [activeProvider?.label, activeProvider?.provider, buildSourceReport, episode, error, language, lastPlayerError]);

  useEffect(() => {
    if (!source || duration <= 0) return;
    // Scrubbing back out of the end zone cancels the card and re-arms it, so
    // the natural onEnded can still surface it.
    if (currentTime / duration < 0.85) {
      if (upNextShownFor.current === upNextKey) upNextShownFor.current = null;
      if (upNextVisible) setUpNextVisible(false);
      return;
    }
    if (currentTime > 0 && currentTime / duration >= 0.9) showUpNext();
  }, [currentTime, duration, showUpNext, source, upNextKey, upNextVisible]);

  useEffect(() => { setUpNextVisible(false); }, [animeId, episode]);

  // ── Swipe between episodes ──
  const swipeOffsetX = useRef(new Animated.Value(0)).current;
  const swipeAnimating = useRef(false);

  const episodeSwipeResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gestureState) =>
          Math.abs(gestureState.dx) > 20 && Math.abs(gestureState.dx) > Math.abs(gestureState.dy) * 1.2,
        onPanResponderMove: (_, gestureState) => {
          if (swipeAnimating.current) return;
          const dx = gestureState.dx;
          const clamped = Math.abs(dx) <= SWIPE_BOUND ? dx : Math.sign(dx) * (SWIPE_BOUND + rubberband(Math.abs(dx) - SWIPE_BOUND));
          swipeOffsetX.setValue(clamped);
        },
        onPanResponderRelease: (_, gestureState) => {
          if (swipeAnimating.current) return;
          const dx = gestureState.dx;
          // RN PanResponder velocity is px/ms — 0.3 px/ms ≈ 300 px/s: a flick commits.
          const flick = Math.abs(gestureState.vx) > 0.3;
          const shouldAdvance = (dx < -50 || (flick && gestureState.vx < 0)) && Boolean(nextKnownEpisode);
          const shouldGoBack = (dx > 50 || (flick && gestureState.vx > 0)) && Boolean(previousKnownEpisode);
          if (!shouldAdvance && !shouldGoBack) {
            // Weak release: snap back fast, carrying a little of the finger's speed.
            Animated.spring(swipeOffsetX, { toValue: 0, speed: 30, bounciness: 6, velocity: gestureState.vx * 1000, useNativeDriver: true }).start();
            return;
          }
          swipeAnimating.current = true;
          const offscreen = dx < 0 || gestureState.vx < 0 ? -Dimensions.get("window").width : Dimensions.get("window").width;
          // Commit flight inherits the release velocity — a flick flies faster than a drag.
          Animated.spring(swipeOffsetX, { toValue: offscreen, speed: 30, bounciness: 0, velocity: gestureState.vx * 1000, useNativeDriver: true }).start(() => {
            swipeOffsetX.setValue(0);
            swipeAnimating.current = false;
            if (shouldAdvance && nextKnownEpisode) {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              goToEpisode(nextKnownEpisode);
            } else if (shouldGoBack && previousKnownEpisode) {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              goToEpisode(previousKnownEpisode);
            }
          });
        },
        onPanResponderTerminate: () => {
          // A stolen touch (call, notification, scroll) must never leave the
          // episode grid parked mid-swipe with no release to spring it back.
          if (swipeAnimating.current) return;
          Animated.spring(swipeOffsetX, { toValue: 0, useNativeDriver: true }).start();
        },
      }),
    [nextKnownEpisode, previousKnownEpisode, goToEpisode, swipeOffsetX],
  );

  const swipeDirectionHint = useMemo(() => {
    if (!nextKnownEpisode && !previousKnownEpisode) return null;
    if (nextKnownEpisode && !previousKnownEpisode) return `Next: EP ${nextKnownEpisode}`;
    if (!nextKnownEpisode && previousKnownEpisode) return `Prev: EP ${previousKnownEpisode}`;
    return `EP ${previousKnownEpisode} ← → EP ${nextKnownEpisode}`;
  }, [nextKnownEpisode, previousKnownEpisode]);

  const seekFromBar = (event: { nativeEvent: { locationX: number } }) => {
    if (duration > 0 && progressWidth > 0) {
      // Release point is authoritative (tap-to-seek lands where the finger
      // lifted); dragPctRef only covers a release event with no usable x.
      const locationPct = (event.nativeEvent.locationX / progressWidth) * 100;
      const pct = Number.isFinite(locationPct) ? Math.max(0, Math.min(100, locationPct)) : dragPctRef.current;
      const target = Math.max(0, Math.min(duration, (pct / 100) * duration));
      markIntentionalSeek(target);
      videoRef.current?.seek(target);
      // Follow the finger immediately — without this the label froze at the
      // pre-seek time for the whole buffering spinner.
      setCurrentTime(target);
    }
    setIsScrubbing(false);
    setDragPreviewPct(null);
  };

  const onBarTouchMove = (event: { nativeEvent: { locationX: number } }) => {
    if (duration > 0 && progressWidth > 0) {
      const pct = Math.max(0, Math.min(100, (event.nativeEvent.locationX / progressWidth) * 100));
      dragPctRef.current = pct;
      dragPctAnim.setValue(pct); // layout props can't ride the native driver; JS writes still skip the render cycle
      const now = Date.now();
      if (now - lastPreviewUpdate.current >= 60) {
        lastPreviewUpdate.current = now;
        setDragPreviewPct(pct); // feeds ONLY the scrub time label
      }
    }
  };

  const onBarTouchStart = () => {
    dragPctRef.current = progressPct;
    dragPctAnim.setValue(progressPct);
    setIsScrubbing(true);
    setDragPreviewPct(progressPct);
  };

  const enterFullscreen = useCallback(() => {
    // Close every overlay so fullscreen never opens with a hidden-behind-modal
    // state, and force chrome visible — opening with showControls=false looked
    // like "fullscreen has no controls".
    setActivePanel(null);
    setShowControls(true);
    setManualFullscreen(true);
    if (Platform.OS !== "web") lockForceLandscape();
  }, [lockForceLandscape]);

  const exitFullscreen = useCallback(() => {
    setManualFullscreen(false);
    // Keep chrome visible on exit so the inline player never looks dead.
    setShowControls(true);
    if (Platform.OS !== "web") {
      // Lock portrait briefly before unlocking so Android doesn't stay stuck
      // in the last forced landscape when auto-rotate is OFF.
      void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT).catch(() => {}).finally(() => {
        void ScreenOrientation.unlockAsync().catch(() => {});
      });
    }
  }, []);

  const enterPiP = useCallback(() => {
    if (Platform.OS === "web") return;
    const ref = videoRef.current as unknown as { enterPictureInPicture?: () => void } | null;
    if (typeof ref?.enterPictureInPicture !== "function") { setPipAvailable(false); return; }
    try {
      ref.enterPictureInPicture();
    } catch {
      // Device throws where PiP is unsupported — hide the button for good.
      setPipAvailable(false);
    }
  }, []);

  const onPipStatusChanged = useCallback((event: { isActive?: boolean }) => {
    const active = event?.isActive === true;
    pipActiveRef.current = active;
    setPipActive(active);
    if (!active) {
      // Flush time held in refs while the system owned the frame.
      setCurrentTime(currentTimeRef.current);
      setPlayableDuration(playableDurationRef.current);
    }
  }, []);

  // Rail lock button: freezing chrome AND hiding it is what makes the lock
  // real — previously playerLocked could never be set to true at all.
  const engagePlayerLock = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setPlayerLocked(true);
    setShowControls(false);
  }, []);

  // Lock requires a second tap within 1.6s — pocket touches and accidental
  // taps on the pill stop unlocking the whole player.
  const [unlockArmed, setUnlockArmed] = useState(false);
  const unlockArmTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestUnlock = useCallback(() => {
    if (unlockArmTimer.current) { clearTimeout(unlockArmTimer.current); unlockArmTimer.current = null; }
    if (unlockArmed) {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      setPlayerLocked(false);
      setShowControls(true);
      setUnlockArmed(false);
      return;
    }
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setUnlockArmed(true);
    unlockArmTimer.current = setTimeout(() => setUnlockArmed(false), 1_600);
  }, [unlockArmed]);

  // Download status toasts self-dismiss so "SAVED." never lingers forever.
  useEffect(() => {
    if (!downloadMessage) return;
    const timer = setTimeout(() => setDownloadMessage(null), 4_000);
    return () => clearTimeout(timer);
  }, [downloadMessage]);

  useEffect(() => {
    if (!manualFullscreen || Platform.OS === "web") return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => { exitFullscreen(); return true; });
    return () => subscription.remove();
  }, [manualFullscreen, exitFullscreen]);

  useEffect(() => {
    const hasPlayable = Boolean(source) || Boolean(embedSource);
    if (!hasPlayable || !showControls || activePanel) return;
    if (isScrubbing) return; // never hide the chrome out from under a scrub
    // NOTE: currentTime is deliberately NOT a dep — progress ticks every
    // second and would reset this timer forever, so chrome could never hide.
    const timer = setTimeout(() => setShowControls(false), 3_500);
    return () => clearTimeout(timer);
  }, [showControls, activePanel, manualFullscreen, source?.url, embedSource?.url, isScrubbing]);

  useEffect(() => {
    if (embedSource && !source) setShowControls(true);
  }, [embedSource?.url, source]);

  // Controls fade instead of popping — 180ms opacity, cause → effect only.
  const controlsOpacity = useRef(new Animated.Value(0)).current;
  const [controlsRendered, setControlsRendered] = useState(true);
  const controlsFadeJob = useRef<Animated.CompositeAnimation | null>(null);
  useEffect(() => {
    if (controlsFadeJob.current) { controlsFadeJob.current.stop(); controlsFadeJob.current = null; }
    if (showControls && !playerLocked) {
      setControlsRendered(true);
      controlsOpacity.setValue(0);
      const job = Animated.timing(controlsOpacity, { toValue: 1, duration: 180, useNativeDriver: true });
      controlsFadeJob.current = job;
      job.start(() => { controlsFadeJob.current = null; });
    } else {
      const job = Animated.timing(controlsOpacity, { toValue: 0, duration: 180, useNativeDriver: true });
      controlsFadeJob.current = job;
      job.start(({ finished }) => { controlsFadeJob.current = null; if (finished) setControlsRendered(false); });
    }
  }, [controlsOpacity, playerLocked, showControls]);

  const onProgressLayout = (event: LayoutChangeEvent) => setProgressWidth(event.nativeEvent.layout.width);

  // Priority: renditions parsed from the Auto manifest → ExoPlayer
  // bitrate caps (Android) → provider-claimed labels.
  const displayedQualityOptions: WatchQualityOption[] = parsedQualityOptions
    ? parsedQualityOptions
    : source
      ? (adaptiveCapOptions.length ? adaptiveCapOptions : sourceQualityOptions)
      : sourceQualityOptions.map((item) => ({ id: item.id, label: item.label, requestQuality: item.requestQuality, source: item.source }));

  const selectedSubtitleUrl = useMemo(
    () => (source?.subtitles?.length && subtitlePrefs?.enabled ? matchSubtitleTrack(source.subtitles, subtitlePrefs.preferredLanguage)?.url ?? null : null),
    [source?.subtitles, subtitlePrefs?.enabled, subtitlePrefs?.preferredLanguage],
  );

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const bufferPct = duration > 0 && playableDuration > 0 ? Math.min(100, (playableDuration / duration) * 100) : 0;
  // Segmented track tint from real OP/ED ranges (provider + AniSkip merged).
  const chapterTrack = useMemo(() => chapterTrackSegments(skipSegments, duration), [skipSegments, duration]);

  if (invalidId) {
    return <NativeScreen scroll={false} style={styles.fill}>
      <View style={styles.invalidWrap}>
        <DotLabel tone="signal">COULDN’T LOAD THIS</DotLabel>
        <Text style={styles.invalidTitle}>This watch link is invalid.</Text>
        <NothingButton label="GO BACK" onPress={() => router.back()} variant="outline" />
      </View>
    </NativeScreen>;
  }

  if (nsfwBlocked && isHentai) {
    return <NativeScreen><ContentLock onOpenSettings={() => router.push("/settings" as never)} /></NativeScreen>;
  }
  return <NativeScreen scroll={false} style={styles.fill}>
    <StatusBar hidden={manualFullscreen} />

    {/* ── Video Container + Gesture Layer ── */}
    {/* NOTE: panHandlers live on the sibling overlay below, NOT on this parent.
        Parent-level onStartShouldSetPanResponder stole Pressable touches and the
        native Video SurfaceView eats touches aimed behind it. */}
    <View style={[styles.videoShell, manualFullscreen && ps.videoShellFullscreen]} onLayout={(event) => { stageWidthRef.current = event.nativeEvent.layout.width; }}>
      {embedSource && !source ? <EmbedPlayer uri={embedSource.url} headers={nativePlaybackHeaders(playbackHeaders)} onError={() => handleProviderBlockedRef.current("player")} onLoaded={() => { embedReadyRef.current = true; setShowControls(true); }} /> : null}
      {source ? <Video key={`${activeProvider?.id ?? "default"}${poolMountNonce ? `-${poolMountNonce}` : ""}`} ref={videoRef} style={StyleSheet.absoluteFill} source={{ uri: videoSourceUri, headers: videoSourceHeaders, type: videoContentType, bufferConfig: videoBufferConfig }}
        paused={!isPlaying} rate={is2xSeeking ? 2.0 : speed} resizeMode={fillMode} muted={muted} volume={volume}
        maxBitRate={adaptiveBitrateCap ?? undefined}
        selectedVideoTrack={videoTrackSelection ?? undefined}
        // 1s progress ticks: the default (~250ms) re-rendered the entire
        // watch screen 4×/s during playback for a scrubber that shows
        // whole seconds.
        progressUpdateInterval={1000}
        onLoad={(data: OnLoadData) => { if (__DEV__) console.log(`[watch] first-frame t=${Date.now() - _watchMountTime}ms provider=${activeProvider?.id ?? "?"}`); setDuration(data.duration); sourceFirstFrame.current = true; sourceStarted.current = true; setPlayerStatus("playing"); setIsPlaying(true); setLastPlayerError(null); setShowControls(true); const remountTarget = remountSeek.current; if (remountTarget !== null) { remountSeek.current = null; pendingResume.current = null; const clamped = Math.max(0, Math.min(data.duration > 0 ? data.duration : remountTarget, remountTarget)); if (clamped > 1) { markIntentionalSeek(clamped); videoRef.current?.seek(clamped); setCurrentTime(clamped); } } }}
        onProgress={handleVideoProgress}
        onBuffer={(data: OnBufferData) => { setBuffering(data.isBuffering); }}
        onVideoTracks={handleVideoTracks}
        onBandwidthUpdate={handleBandwidthUpdate}
        onPictureInPictureStatusChanged={onPipStatusChanged}
        onError={(event: any) => { const detail = event?.error?.errorString || event?.error?.errorCode || "Unknown player error"; const mountedUrl = source?.url ?? null; if (poolActive) { stashRemountSeek(); setPoolActive(false); streamPoolNative.end(); setPoolBlocked((prev) => new Set(prev).add(String(mountedUrl ?? ""))); setPoolMountNonce((v) => v + 1); setSourceRevision((v) => v + 1); return; } if (shouldRefreshMasterOnVariantError({ errorDetail: String(detail), variantUrl: mountedUrl, refreshedAlready: variantTokenRefreshAttempted.current === mountedUrl })) { variantTokenRefreshAttempted.current = mountedUrl; stashRemountSeek(); void refreshVariantFromMaster(); return; } setLastPlayerError(String(detail)); setPlayerStatus("error"); if (!useSourceProxy) { stashRemountSeek(); setUseSourceProxy(true); setSourceRevision((v) => v + 1); return; } handleProviderBlockedRef.current("player"); }}
        onEnd={() => { const reachedEnd = duration > 30 && currentTime >= Math.max(1, duration - 2); if (!sourceStarted.current || !reachedEnd) return; if (auth.user) { history.save.mutate({ animeId, animeTitle: title, animeImage: image || null, episode, episodeTitle: selectedEpisode?.title || null, episodeThumbnail: selectedEpisode?.thumbnail || null, progress: duration || currentTime, duration: duration || currentTime, totalEpisodes: filteredEpisodes.length || undefined }); if (providerSync.connected.length) providerSync.pushProgress.mutate({ animeId, episode, progress: Math.floor(duration || currentTime), status: "completed" }); } showUpNext(); }}
      /> : (embedSource && !error) ? null : <View style={styles.videoPlaceholder}>
        {loadingServers ? <ProviderDiscoveryLoader attempt={serverAttempt} /> : loadingStream ? <View style={styles.thumbnailLoading}>
          <Image source={{ uri: selectedEpisode?.thumbnail || watchBackdrop || image || "" }} style={StyleSheet.absoluteFillObject} contentFit="cover" cachePolicy="memory-disk" />
          <View style={styles.thumbnailLoadingShade} />
          <View style={styles.thumbnailLoadingContent}><View style={styles.thumbnailPlay}><Play size={18} color={nothing.black} weight="fill" /></View><Text style={styles.thumbnailEpisode}>{`Episode ${episode}`}</Text><Text numberOfLines={2} style={styles.thumbnailTitle}>{selectedEpisode?.title || title}</Text><Text style={styles.thumbnailStatus}>Starting video</Text></View>
        </View> : error ? <Text style={styles.errorText}>{error}</Text> : <Text style={styles.placeholderText}>Preparing video</Text>}
      </View>}

      {/* ── Subtitle Layer (lifts above the bottom deck while chrome is
          visible so cues are never hidden behind the timeline). ── */}
      {subtitlePrefs ? <View style={[styles.subtitleWrapper, showControls && !playerLocked ? styles.subtitleWrapperWithControls : manualFullscreen ? styles.subtitleWrapperFullscreen : null]} pointerEvents="none"><SubtitleRenderer cues={activeSubtitles} preferences={subtitlePrefs} /></View> : null}

      {/* ── Gesture overlay: sits ABOVE native Video, BELOW chrome.
          This is what makes tap-to-toggle reliable — touches no longer have to
          bubble through the ExoPlayer SurfaceView to the parent. Sibling
          chrome above (zIndex 3) still wins hit-test on buttons. */}
      {source && !playerLocked ? <View style={styles.gestureOverlay} {...panResponder.panHandlers} /> : null}

      {/* Center buffering veil — visible with chrome hidden too, so buffering
          never reads as "frozen". */}
      {source && buffering && !embedSource ? (
        <View pointerEvents="none" style={styles.bufferingVeil}>
          <ActivityIndicator size="large" color={nothing.white} />
        </View>
      ) : null}

      {/* ── Embed frame: the same player silhouette as native inline — top
          bar (back / title / EMBED pill) and bottom deck
          (provider line / fullscreen). The WebView keeps its own playback
          controls; this frame only makes it read as the same player. Taps
          pass through to the WebView (box-none), buttons stay hittable. */}
      {embedSource && !source ? (
        <View style={styles.embedFrame} pointerEvents="box-none">
          {showControls && !playerLocked ? (
            <View style={styles.embedChromeGroup} pointerEvents="box-none">
              <View style={styles.embedTopBar} pointerEvents="box-none">
                <Pressable onPress={() => { if (manualFullscreen) exitFullscreen(); else router.back(); }} accessibilityRole="button" accessibilityLabel="Go back" style={styles.iconButton} hitSlop={10}>
                  <ArrowLeft size={22} color={nothing.white} weight="bold" />
                </Pressable>
                <View pointerEvents="none" style={styles.playerTitleWrap}>
                  <Text allowFontScaling={false} style={styles.playerTitle} numberOfLines={1} ellipsizeMode="tail">{`${title} - Episode ${episode}`}</Text>
                </View>
                <View pointerEvents="box-none" style={styles.topRightRow}>
                  <Pressable onPress={() => setShowControls(false)} accessibilityRole="button" accessibilityLabel="Hide overlay" style={styles.subPillBadge} hitSlop={8}>
                    <Text style={styles.subPillBadgeText}>EMBED</Text>
                  </Pressable>
                </View>
              </View>
              <View style={styles.embedBottomDeck} pointerEvents="box-none">
                <View pointerEvents="none" style={styles.embedBottomInfo}>
                  <Text style={styles.embedBottomLabel} numberOfLines={1}>{activeProvider ? `${activeProvider.label} · EMBEDDED STREAM` : "EMBEDDED STREAM"}</Text>
                </View>
                <Pressable onPress={manualFullscreen ? exitFullscreen : enterFullscreen} accessibilityRole="button" accessibilityLabel={manualFullscreen ? "Exit fullscreen" : "Enter fullscreen"} style={styles.iconButton} hitSlop={8}>
                  {manualFullscreen ? <ArrowsIn size={20} color={nothing.white} weight="bold" /> : <ArrowsOut size={20} color={nothing.white} weight="bold" />}
                </Pressable>
              </View>
            </View>
          ) : null}
          {!showControls && !playerLocked ? (
            <View style={styles.embedHiddenToggle} pointerEvents="box-none">
              <Pressable onPress={() => setShowControls(true)} accessibilityRole="button" accessibilityLabel="Show player overlay" style={styles.embedShowButton} hitSlop={10}>
                <ArrowsOut size={16} color={nothing.white} weight="bold" />
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* ── Mini progress: always visible when chrome is hidden, so inline
          never looks dead and matches the reference layout's timeline. ── */}
      {source && !showControls && !playerLocked && duration > 0 ? (
        <View style={styles.miniProgress} pointerEvents="none">
          <View style={[styles.miniProgressBuffered, { width: `${bufferPct}%` }]} />
          <View style={[styles.miniProgressPlayed, { width: `${progressPct}%` }]} />
        </View>
      ) : null}

      {/* ── Download / status toast (auto-dismisses) ── */}
      {downloadMessage ? (
        <View style={styles.statusToast} pointerEvents="none">
          <Download size={13} color={nothing.white} weight="bold" />
          <Text style={styles.statusToastText}>{downloadMessage}</Text>
        </View>
      ) : null}

      {/* ── PLAYER CHROME ── */}

      {/* Double-tap feedback */}
      {doubleTapSide ? (
        <Animated.View style={[styles.doubleTapOverlay, { left: doubleTapSide === "left" ? "12%" : undefined, right: doubleTapSide === "right" ? "12%" : undefined, opacity: doubleTapAnim }]} pointerEvents="none">
          {doubleTapSide === "left" ? <Rewind size={36} color={nothing.white} weight="bold" /> : <FastForward size={36} color={nothing.white} weight="bold" />}
          <Text style={styles.doubleTapText}>{doubleTapSide === "left" ? `-${doubleTapSeconds}s` : `+${doubleTapSeconds}s`}</Text>
        </Animated.View>
      ) : null}

      {/* Main controls — mounted only while visible (fading in or visible).
          When hidden they are fully unmounted so they never block touches
          on the gesture layer. pointerEvents switches with visibility, so
          buttons still win hit-test when chrome is up. */}
      {source && controlsRendered ? (
        <Animated.View style={[styles.controlsBackdrop, manualFullscreen && styles.controlsBackdropFullscreen, { opacity: controlsOpacity }]} pointerEvents={showControls && !playerLocked ? "box-none" : "none"}>
          {/* No edge scrims: the solid bands left hard black lines across
              the picture whenever chrome was visible. The uniform backdrop
              dim above is the only darkening. */}
          {/* TOP BAR */}
          <View style={styles.topBar}>
            <Pressable onPress={() => { if (manualFullscreen) exitFullscreen(); else router.back(); }} accessibilityRole="button" accessibilityLabel="Go back" style={styles.iconButton} hitSlop={10}>
              <ArrowLeft size={22} color={nothing.white} weight="bold" />
            </Pressable>
            <Text allowFontScaling={false} style={styles.playerTitle} numberOfLines={1} ellipsizeMode="tail">{`${title} - Episode ${episode}`}</Text>
            <View style={styles.topRightRow}>
              <Pressable onPress={() => setActivePanel("speed")} accessibilityRole="button" accessibilityLabel="Playback speed" style={styles.iconButton} hitSlop={8}>
                <Speedometer size={18} color={nothing.white} weight="bold" />
              </Pressable>
              <Pressable onPress={() => setActivePanel(activePanel === "subtitles" ? null : "subtitles")} accessibilityRole="button" accessibilityLabel="Subtitles" style={[styles.iconButton, activePanel === "subtitles" && styles.iconButtonActive]} hitSlop={8}>
                <Subtitles size={18} color={activePanel === "subtitles" ? nothing.red : "#FFF"} weight="bold" />
              </Pressable>
              <Pressable onPress={() => setActivePanel(activePanel === "settings" ? null : "settings")} accessibilityRole="button" accessibilityLabel="Settings" style={[styles.iconButton, activePanel === "settings" && styles.iconButtonActive]} hitSlop={8}>
                <Gear size={18} color={activePanel === "settings" ? nothing.red : "#FFF"} weight="bold" />
              </Pressable>
            </View>
          </View>

          {/* BOTTOM CONTROLS */}
          <View style={styles.bottomDeck}>
            {/* Resume pill — resume hides near the end (there is nothing left
                to resume). Skip lives in the single floating overlay button
                below so it never renders twice. */}
            {(resumePosition && (duration <= 0 || resumePosition < duration * 0.9)) ? (
              <View style={styles.contextActions}>
                <Pressable onPress={() => { pendingResume.current = resumePosition; markIntentionalSeek(resumePosition); videoRef.current?.seek(resumePosition); setResumePosition(null); }} accessibilityRole="button" style={styles.resumeBtn}>
                  <Play size={12} color={nothing.white} weight="fill" />
                  <Text style={styles.resumeBtnText}>{`Resume ${formatTime(resumePosition)}`}</Text>
                </Pressable>
              </View>
            ) : null}

            {/* Timeline */}
            <View style={styles.timelineRow}>
              <Text allowFontScaling={false} style={styles.timeLabel}>{formatTime(currentTime)}</Text>
              <View style={styles.progressBarTrack} onLayout={onProgressLayout} onTouchStart={onBarTouchStart} onTouchMove={onBarTouchMove} onTouchEnd={seekFromBar} accessibilityRole="adjustable" accessibilityLabel="Seek bar">
                <View style={[styles.progressBuffered, isScrubbing && styles.progressTrackThick, { width: `${bufferPct}%` }]} />
                {isScrubbing
                  ? <Animated.View style={[styles.progressPlayed, styles.progressTrackThick, { width: dragPctAnim.interpolate({ inputRange: [0, 100], outputRange: ["0%", "100%"] }) }]} />
                  : <View style={[styles.progressPlayed, { width: `${progressPct}%` }]} />}
                {chapterTrack.map((segment) => <View key={segment.kind} style={[styles.chapterMarker, { left: `${segment.leftPct}%`, width: `${segment.widthPct}%` }]} />)}
                {isScrubbing
                  ? <Animated.View style={[styles.scrubberKnob, styles.scrubberKnobActive, { left: dragPctAnim.interpolate({ inputRange: [0, 100], outputRange: ["0%", "100%"] }) }]} />
                  : <View style={[styles.scrubberKnob, { left: `${progressPct}%` }]} />}
                {dragPreviewPct !== null ? <View style={[styles.dragPreview, { left: `${Math.max(0, Math.min(dragPreviewPct, 100))}%` }]}><Text style={styles.dragPreviewText}>{formatTime((dragPreviewPct / 100) * duration)}</Text></View> : null}
              </View>
              <Text allowFontScaling={false} style={styles.timeLabel}>{formatTime(duration)}</Text>
            </View>

            {/* Action rail — reference layout: lock+volume | −10 prev play next +10 | download fullscreen.
                ±10 uses numbered icons — the old rail had two identical SkipBack/SkipForward
                pairs (±10 vs prev/next episode) that were impossible to tell apart. */}
            <View style={styles.actionRail}>
              <View style={styles.railSide}>
                <Pressable onPress={engagePlayerLock} accessibilityRole="button" accessibilityLabel="Lock player controls" style={styles.railBtn} hitSlop={8}>
                  <Lock size={18} color={nothing.white} weight="bold" />
                </Pressable>
                <Pressable onPress={() => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); setMuted((m) => !m); }} accessibilityRole="button" accessibilityLabel={muted ? "Unmute" : "Mute"} style={styles.railBtn} hitSlop={8}>
                  {muted ? <SpeakerNone size={18} color={nothing.white} weight="bold" /> : <SpeakerHigh size={18} color={nothing.white} weight="bold" />}
                </Pressable>
              </View>
              <View style={styles.railCenter}>
                <Pressable onPress={() => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); seekBy(-10); }} accessibilityRole="button" accessibilityLabel="Back 10 seconds" style={styles.railBtn} hitSlop={8}>
                  <AppIcon name="rewind-10" size={23} color={nothing.white} />
                </Pressable>
                <Pressable disabled={!previousKnownEpisode} onPress={() => previousKnownEpisode && goToEpisode(previousKnownEpisode)} accessibilityRole="button" accessibilityLabel="Previous episode" style={[styles.railBtn, !previousKnownEpisode && styles.railBtnDisabled]} hitSlop={8}>
                  <SkipBack size={20} color={nothing.white} weight="fill" />
                </Pressable>
                <Pressable onPress={() => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); setIsPlaying((p) => !p); }} onLongPress={beginHoldSpeed} onPressOut={stopHoldSpeed} delayLongPress={400} accessibilityRole="button" accessibilityLabel={isPlaying ? "Pause" : "Play"} accessibilityHint="Hold for 2x speed" style={[styles.bigPlayButton, manualFullscreen && styles.bigPlayButtonFullscreen]}>
                  {isPlaying ? <Pause size={26} color={nothing.black} weight="fill" /> : <Play size={26} color={nothing.black} weight="fill" style={{ marginLeft: 2 }} />}
                </Pressable>
                <Pressable disabled={!nextKnownEpisode} onPress={nextEpisode} accessibilityRole="button" accessibilityLabel="Next episode" style={[styles.railBtn, !nextKnownEpisode && styles.railBtnDisabled]} hitSlop={8}>
                  <SkipForward size={20} color={nothing.white} weight="fill" />
                </Pressable>
                <Pressable onPress={() => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); seekBy(10); }} accessibilityRole="button" accessibilityLabel="Forward 10 seconds" style={styles.railBtn} hitSlop={8}>
                  <AppIcon name="fast-forward-10" size={23} color={nothing.white} />
                </Pressable>
              </View>
              <View style={styles.railSideRight}>
                {offlineDownload ? (
                  <Pressable onPress={() => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); playOffline(); }} onLongPress={() => { void removeDownload(); }} accessibilityRole="button" accessibilityLabel="Play saved download" accessibilityHint="Long press to remove the saved copy" style={styles.railBtn} hitSlop={8}>
                    <DownloadSimple size={19} color={nothing.green} weight="bold" />
                  </Pressable>
                ) : (
                  <Pressable onPress={() => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); if (downloadBlocked) { setDownloadMessage("THIS SOURCE CANNOT BE SAVED FOR OFFLINE VIEWING"); return; } void onDownloadPress(); }} accessibilityRole="button" accessibilityLabel="Download episode" accessibilityHint="Opens quality options when the provider offers them" accessibilityState={{ disabled: downloadBlocked }} style={[styles.railBtn, downloadBlocked && styles.railBtnDisabled]} hitSlop={8}>
                    <Download size={19} color={downloadBlocked ? nothing.dim : nothing.white} weight="bold" />
                  </Pressable>
                )}
                {pipAvailable && source ? (
                  <Pressable onPress={() => enterPiP()} accessibilityRole="button" accessibilityLabel="Picture in picture" style={styles.railBtn} hitSlop={8}>
                    <PictureInPicture size={18} color={nothing.white} weight="bold" />
                  </Pressable>
                ) : null}
                <Pressable onPress={manualFullscreen ? exitFullscreen : enterFullscreen} accessibilityRole="button" accessibilityLabel={manualFullscreen ? "Exit fullscreen" : "Enter fullscreen"} style={styles.railBtn} hitSlop={8}>
                  {manualFullscreen ? <ArrowsIn size={18} color={nothing.white} weight="bold" /> : <ArrowsOut size={18} color={nothing.white} weight="bold" />}
                </Pressable>
              </View>
            </View>
          </View>
        </Animated.View>
      ) : null}

      {/* Skip Intro/Outro (positioned bottom-right) */}
      {skipKind === "intro" && !playerLocked ? (
        <Pressable style={styles.skipButtonOverlay} onPress={() => skip("intro")} accessibilityRole="button" accessibilityLabel="Skip intro" accessibilityHint="Skips the opening sequence">
          <SkipForward size={14} color={nothing.white} weight="bold" />
          <Text allowFontScaling={false} style={styles.skipButtonText}>{`SKIP INTRO`}</Text>
          <Text style={styles.skipCountdown}>{`· ${Math.max(0, Math.round((skipSegments.intro?.endTime ?? currentTime) - currentTime))}s`}</Text>
        </Pressable>
      ) : null}
      {skipKind === "outro" && !playerLocked ? (
        <Pressable style={styles.skipButtonOverlay} onPress={() => skip("outro")} accessibilityRole="button" accessibilityLabel="Skip outro" accessibilityHint="Skips the ending sequence">
          <SkipForward size={14} color={nothing.white} weight="bold" />
          <Text allowFontScaling={false} style={styles.skipButtonText}>{`SKIP OUTRO`}</Text>
          <Text style={styles.skipCountdown}>{`· ${Math.max(0, Math.round((skipSegments.outro?.endTime ?? currentTime) - currentTime))}s`}</Text>
        </Pressable>
      ) : null}

      {/* Up-next card: next poster + title. Waits for the user unless the
          auto-play preference runs the 5s countdown shown in the kicker. */}
      {source && upNextVisible && nextKnownEpisode && !playerLocked ? (
        <View style={styles.upNextCard}>
          {nextEpisodeDisplay?.thumbnail ? <Image source={{ uri: nextEpisodeDisplay.thumbnail }} style={styles.upNextPoster} contentFit="cover" cachePolicy="memory-disk" /> : null}
          <View style={styles.upNextCopy}>
            <Text style={styles.upNextKicker}>{upNextCountdown !== null ? `UP NEXT · ${upNextCountdown}s` : "UP NEXT"}</Text>
            <Text numberOfLines={1} style={styles.upNextTitle}>{`EP ${nextKnownEpisode}${nextEpisodeDisplay?.title ? ` · ${nextEpisodeDisplay.title}` : ""}`}</Text>
            <View style={styles.upNextRow}>
              <Pressable onPress={() => { setUpNextVisible(false); goToEpisode(nextKnownEpisode); }} accessibilityRole="button" accessibilityLabel="Play next episode now" style={styles.upNextPlay} hitSlop={8}>
                <Text style={styles.upNextPlayText}>PLAY NOW</Text>
              </Pressable>
              <Pressable onPress={dismissUpNext} accessibilityRole="button" accessibilityLabel="Dismiss up next" style={styles.upNextDismiss} hitSlop={8}>
                <X size={15} color={nothing.white} weight="bold" />
              </Pressable>
            </View>
          </View>
        </View>
      ) : null}

      {/* Locked state */}
      {playerLocked ? (
        <Pressable style={[styles.lockedPill, unlockArmed && styles.lockedPillArmed]} onPress={requestUnlock} accessibilityRole="button" accessibilityLabel="Unlock player" accessibilityHint="Tap twice to unlock player controls">
          <Lock size={16} color={unlockArmed ? nothing.red : "#FFF"} weight="bold" />
          <Text style={styles.lockedText}>{unlockArmed ? "Tap again to unlock" : "Controls locked"}</Text>
        </Pressable>
      ) : null}

      {/* Gesture HUD overlays */}
      {is2xSeeking ? (
        <View style={chrome.badge2x} pointerEvents="none">
          <FastForward size={16} color={nothing.white} weight="bold" />
          <Text style={chrome.badge2xText}>2X SPEED</Text>
        </View>
      ) : null}
      {volumeHud !== null ? (
        <View style={chrome.verticalBarWrap} pointerEvents="none">
          <View style={chrome.verticalBarBg}><View style={[chrome.verticalBarFill, { height: `${volumeHud}%` }]} /></View>
          <View style={chrome.verticalBarLabel}>
            {volumeHud === 0 ? <SpeakerNone size={14} color={nothing.white} weight="bold" /> : <SpeakerHigh size={14} color={nothing.white} weight="bold" />}
            <Text style={chrome.verticalBarText}>{volumeHud}%</Text>
          </View>
        </View>
      ) : null}
      {brightnessHud !== null ? (
        <View style={chrome.verticalBarWrapLeft} pointerEvents="none">
          <View style={chrome.verticalBarBg}><View style={[chrome.verticalBarFillBright, { height: `${brightnessHud}%` }]} /></View>
          <View style={chrome.verticalBarLabel}>
            <Sun size={14} color={nothing.white} weight="bold" />
            <Text style={chrome.verticalBarText}>{brightnessHud}%</Text>
          </View>
        </View>
      ) : null}
      {seekHud !== null ? (
        <View style={styles.seekHud} pointerEvents="none">
          <Text style={styles.seekHudDelta}>{seekDeltaLabel(seekHud.delta)}</Text>
          <Text style={styles.seekHudTime}>{`${formatTime(seekHud.target)} / ${formatTime(duration)}`}</Text>
        </View>
      ) : null}

      {/* ── Settings panel — quality + playback info ── */}
      {source && activePanel === "settings" && !playerLocked ? <View style={ps.settingsOverlay}>
        <View style={ps.settingsHeader}>
          <Text style={ps.settingsHeaderText}>Settings</Text>
          <Pressable onPress={() => setActivePanel(null)} accessibilityRole="button" accessibilityLabel="Close settings" hitSlop={8}>
            <X size={15} color={nothing.white} weight="bold" />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={ps.settingsContent} showsVerticalScrollIndicator={false}>
          <Text style={ps.sectionLabel}>{t("player.quality")}</Text>
          <View style={ps.chipRow}>
            {displayedQualityOptions.length ? displayedQualityOptions.map((item: WatchQualityOption) => {
              const selected = displayedQuality.toLowerCase() === item.label.toLowerCase();
              return <Pressable accessibilityRole="button" key={item.id} onPress={() => {
                if (source && String(source.url || "").startsWith("file://")) {
                  setDownloadMessage("The saved copy plays at its saved quality");
                  return;
                }
                if (source) void selectAdaptiveQuality(item); else if (item.source) selectQuality(item.source);
              }} style={[ps.chip, selected && ps.chipActive]}><Text style={[ps.chipText, selected && ps.chipTextActive]}>{item.label}</Text></Pressable>;
            }) : <Text style={ps.emptyLine}>{t("player.nothingSelectable")}</Text>}
          </View>
          {(() => {
            const ceiling = parsedQualityOptions?.find((option) => option.requestQuality !== "auto")?.label ?? null;
            if (liveHeight) return <Text style={ps.emptyLine}>{autoQualityLine({ ceilingLabel: ceiling, liveHeight })}</Text>;
            return ceiling ? <Text style={ps.emptyLine}>{`Auto · up to ${ceiling}`}</Text> : null;
          })()}
          {parsedQualityNote ? <Text style={ps.emptyLine} numberOfLines={1}>{parsedQualityNote}</Text> : null}

          <Text style={ps.sectionLabel}>INFO</Text>
          <View style={ps.infoRow}>
            <Text style={ps.infoLabel}>Server</Text>
            <Text style={ps.infoValue}>{activeProvider?.label || "Unknown"}</Text>
          </View>
          <View style={ps.infoRow}>
            <Text style={ps.infoLabel}>Quality</Text>
            <Text style={ps.infoValue}>{displayedQuality || "Auto"}</Text>
          </View>
          <View style={ps.infoRow}>
            <Text style={ps.infoLabel}>Language</Text>
            <Text style={ps.infoValue}>{language === "sub" ? "Subtitled" : "Dubbed"}</Text>
          </View>
          <View style={ps.infoRow}>
            <Text style={ps.infoLabel}>Source</Text>
            <Text style={ps.infoValue}>{`${embedSource ? "Embed" : useSourceProxy ? "Proxied" : "Direct"}${poolActive ? " · POOL" : ""}`}</Text>
          </View>
          <View style={ps.infoRow}>
            <Text style={ps.infoLabel}>Format</Text>
            <Text style={ps.infoValue}>{sourceFormatLabel}</Text>
          </View>

          <Text style={ps.sectionLabel}>AUTO-PLAY NEXT EPISODE</Text>
          <View style={ps.chipRow}>
            <Pressable onPress={() => setAutoPlayNext(false)} accessibilityRole="checkbox" accessibilityState={{ checked: false }} accessibilityLabel="Auto-play next episode off" style={[ps.chip, !autoPlayNext && ps.chipActive]}>
              <Text style={[ps.chipText, !autoPlayNext && ps.chipTextActive]}>Off</Text>
            </Pressable>
            <Pressable onPress={() => setAutoPlayNext(true)} accessibilityRole="checkbox" accessibilityState={{ checked: true }} accessibilityLabel="Auto-play next episode on" style={[ps.chip, autoPlayNext && ps.chipActive]}>
              <Text style={[ps.chipText, autoPlayNext && ps.chipTextActive]}>On · 5s</Text>
            </Pressable>
          </View>
          <Text style={ps.emptyLine}>Counts down on the Up Next card, then plays. Pause, seek or dismiss to cancel.</Text>

          <Text style={ps.sectionLabel}>VIDEO FIT</Text>
          <View style={ps.chipRow}>
            <Pressable onPress={() => setFillMode("contain")} accessibilityRole="checkbox" accessibilityState={{ checked: fillMode === "contain" }} accessibilityLabel="Video fit: show the whole frame" style={[ps.chip, fillMode === "contain" && ps.chipActive]}>
              <Text style={[ps.chipText, fillMode === "contain" && ps.chipTextActive]}>Fit</Text>
            </Pressable>
            <Pressable onPress={() => setFillMode("cover")} accessibilityRole="checkbox" accessibilityState={{ checked: fillMode === "cover" }} accessibilityLabel="Video fit: crop to fill the screen" style={[ps.chip, fillMode === "cover" && ps.chipActive]}>
              <Text style={[ps.chipText, fillMode === "cover" && ps.chipTextActive]}>Fill · crop</Text>
            </Pressable>
          </View>

          <Pressable onPress={reportBrokenSource} accessibilityRole="button" accessibilityLabel="Report broken source" style={ps.reportButton}>
            <Text style={ps.reportButtonText}>REPORT BROKEN SOURCE</Text>
          </Pressable>
        </ScrollView>
      </View> : null}

      {/* ── Subtitle panel — language, size, bg, outline, font ── */}
      {source && activePanel === "subtitles" && !playerLocked ? <View style={ps.settingsOverlay}>
        <View style={ps.settingsHeader}>
          <Text style={ps.settingsHeaderText}>Subtitles</Text>
          <Pressable onPress={() => setActivePanel(null)} accessibilityRole="button" accessibilityLabel="Close subtitles" hitSlop={8}>
            <X size={15} color={nothing.white} weight="bold" />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={ps.settingsContent} showsVerticalScrollIndicator={false}>
          <Text style={ps.sectionLabel}>{t("player.subtitles")}</Text>
          <View style={ps.chipRow}>
            {source.subtitles?.length ? <>
              <Pressable accessibilityRole="button" onPress={() => updateSubtitlePrefs({ enabled: false })} style={[ps.chip, subtitlePrefs && !subtitlePrefs.enabled && ps.chipActive]}>
                <Text style={[ps.chipText, subtitlePrefs && !subtitlePrefs.enabled && ps.chipTextActive]}>{t("player.off")}</Text>
              </Pressable>
              {source.subtitles.map((sub) => { const active = subtitlePrefs?.enabled && selectedSubtitleUrl === sub.url; return <Pressable accessibilityRole="button" key={sub.url} onPress={() => updateSubtitlePrefs({ enabled: true, preferredLanguage: sub.lang || sub.label || "en" })} style={[ps.chip, active && ps.chipActive]}><Text numberOfLines={1} style={[ps.chipText, active && ps.chipTextActive]}>{sub.label || sub.lang || "Track"}</Text></Pressable>; })}
            </> : <Text style={ps.emptyLine}>{t("player.noTracks")}</Text>}
          </View>

          <Text style={ps.sectionLabel}>{t("player.subtitleSize")}</Text>
          <View style={ps.chipRow}>
            {[{ label: "S", value: 12 }, { label: "M", value: 14 }, { label: "L", value: 18 }].map((preset) => {
              const active = (subtitlePrefs?.fontSize ?? 14) === preset.value;
              return <Pressable accessibilityRole="button" key={preset.label} onPress={() => updateSubtitlePrefs({ enabled: true, fontSize: preset.value })} style={[ps.chip, active && ps.chipActive]}><Text style={[ps.chipText, active && ps.chipTextActive]}>{preset.label}</Text></Pressable>;
            })}
          </View>

          <Text style={ps.sectionLabel}>BACKGROUND</Text>
          <View style={ps.chipRow}>
            {BG_OPACITY_PRESETS.map((val) => {
              const active = (subtitlePrefs?.bgOpacity ?? 0.55) === val;
              const label = val === 0 ? "Off" : `${Math.round(val * 100)}%`;
              return <Pressable accessibilityRole="button" key={val} onPress={() => updateSubtitlePrefs({ enabled: true, bgOpacity: val })} style={[ps.chip, active && ps.chipActive]}><Text style={[ps.chipText, active && ps.chipTextActive]}>{label}</Text></Pressable>;
            })}
          </View>

          <Text style={ps.sectionLabel}>OUTLINE</Text>
          <View style={ps.chipRow}>
            {OUTLINE_PRESETS.map((val) => {
              const active = (subtitlePrefs?.outlineThickness ?? 2) === val;
              const label = val === 0 ? "Off" : `${val}px`;
              return <Pressable accessibilityRole="button" key={val} onPress={() => updateSubtitlePrefs({ enabled: true, outlineThickness: val })} style={[ps.chip, active && ps.chipActive]}><Text style={[ps.chipText, active && ps.chipTextActive]}>{label}</Text></Pressable>;
            })}
          </View>

          <Text style={ps.sectionLabel}>FONT</Text>
          <View style={ps.chipRow}>
            {SUBTITLE_FONTS.map((font) => {
              const active = (subtitlePrefs?.fontFamily ?? "default") === font.id;
              return <Pressable accessibilityRole="button" key={font.id} onPress={() => updateSubtitlePrefs({ enabled: true, fontFamily: font.id })} style={[ps.chip, active && ps.chipActive]}><Text style={[ps.chipText, active && ps.chipTextActive]}>{font.label}</Text></Pressable>;
            })}
          </View>

          <Text style={ps.sectionLabel}>TIMING OFFSET</Text>
          <View style={ps.chipRow}>
            <Pressable onPress={() => updateSubtitlePrefs({ enabled: true, timeOffset: clampSubtitleOffset((subtitlePrefs?.timeOffset ?? 0) - SUBTITLE_OFFSET_STEP) })} accessibilityRole="button" accessibilityLabel="Decrease subtitle timing offset" style={ps.chip} hitSlop={6}>
              <Text style={ps.chipText}>−</Text>
            </Pressable>
            <View style={ps.offsetValue}>
              <Text accessibilityRole="text" accessibilityLabel={`Subtitle timing offset ${formatSubtitleOffset(subtitlePrefs?.timeOffset ?? 0)}`} style={ps.offsetValueText}>{formatSubtitleOffset(subtitlePrefs?.timeOffset ?? 0)}</Text>
            </View>
            <Pressable onPress={() => updateSubtitlePrefs({ enabled: true, timeOffset: clampSubtitleOffset((subtitlePrefs?.timeOffset ?? 0) + SUBTITLE_OFFSET_STEP) })} accessibilityRole="button" accessibilityLabel="Increase subtitle timing offset" style={ps.chip} hitSlop={6}>
              <Text style={ps.chipText}>+</Text>
            </Pressable>
            {(subtitlePrefs?.timeOffset ?? 0) !== 0 ? (
              <Pressable onPress={() => updateSubtitlePrefs({ timeOffset: 0 })} accessibilityRole="button" accessibilityLabel="Reset subtitle timing offset" style={ps.chip} hitSlop={6}>
                <Text style={ps.chipText}>Reset</Text>
              </Pressable>
            ) : null}
          </View>
          <Text style={ps.emptyLine}>{`Positive delays subtitles, negative advances · ${formatSubtitleOffset(SUBTITLE_OFFSET_MIN)} … ${formatSubtitleOffset(SUBTITLE_OFFSET_MAX)} · ${SUBTITLE_OFFSET_STEP.toFixed(1)}s steps`}</Text>
        </ScrollView>
      </View> : null}

      {source && sleepRemaining && !playerLocked ? <SleepTimerPill remaining={sleepRemaining} onPress={() => setActivePanel("settings")} /> : null}
    </View>

    {/* ── Error ── */}
    {error ? <View style={styles.errorAction}><NothingCard style={styles.errorCard}><DotLabel tone="muted">{futureRelease ? "FUTURE EPISODE" : "VIDEO UNAVAILABLE"}</DotLabel><Text style={styles.errorCopy}>{error}</Text>{lastPlayerError ? <Text style={styles.errorCopy}>{humanPlayerError(lastPlayerError) ?? "Playback failed on this server."}</Text> : null}{lastPlayerError ? <Text style={ps.diagnosticLine}>{`PLAYER · ${lastPlayerError}`}</Text> : null}{skipFetchStatus !== "idle" && skipFetchStatus !== "ok" ? <Text style={ps.diagnosticLine}>{`SKIP DATA · ${skipFetchStatus.toUpperCase()}`}</Text> : null}{futureRelease ? null : <View style={styles.errorBtnRow}><NothingButton label={t("player.retry")} onPress={retry} variant="outline" /><NothingButton label={t("player.switchServer")} onPress={() => handleProviderBlocked("permanent")} variant="outline" /><NothingButton label={t("player.copyError")} onPress={() => { void Clipboard.setStringAsync(`${error}${lastPlayerError ? `\nPLAYER · ${lastPlayerError}` : ""}${skipFetchStatus !== "idle" && skipFetchStatus !== "ok" ? `\nSKIP DATA · ${skipFetchStatus.toUpperCase()}` : ""}\nSERVER · ${activeProvider?.label || "UNKNOWN"} · ${embedSource ? "EMBED" : useSourceProxy ? "PROXY" : "DIRECT"}`).catch(() => {}); }} variant="outline" /><NothingButton label="Report source" onPress={reportBrokenSource} variant="outline" /></View>}</NothingCard></View> : null}

    {/* ── Below player ── */}
    {!manualFullscreen ? <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false} removeClippedSubviews={Platform.OS === "android"} keyboardShouldPersistTaps="handled">
      <View style={styles.th3Section}>
        <Text style={styles.th3Watching}><Text style={styles.th3WatchingMuted}>You are watching </Text><Text style={styles.th3WatchingWhite}>Episode {episode}</Text></Text>
        {swipeDirectionHint ? <View style={styles.swipeHintRow}><AppIcon name="chevron-left" size={12} color={previousKnownEpisode ? nothing.muted : nothing.dim} /><Text style={[styles.swipeHintText, !previousKnownEpisode && !nextKnownEpisode && { color: nothing.dim }]}>{swipeDirectionHint}</Text><AppIcon name="chevron-right" size={12} color={nextKnownEpisode ? nothing.muted : nothing.dim} /></View> : null}
        <View style={styles.th3Tabs}>
          {providers.sub.length > 0 && providers.dub.length > 0 ? (["sub", "dub"] as Language[]).map((item) => { const active = language === item; return <Pressable key={item} accessibilityRole="tab" accessibilityLabel={`${item === "sub" ? "Subtitled" : "Dubbed"}${active ? " (selected)" : ""}`} accessibilityHint="Switch to this audio language" onPress={() => selectLanguage(item)} style={[styles.th3Tab, active && styles.th3TabActive]}><Text allowFontScaling={false} style={[styles.th3TabText, active && styles.th3TabTextActive]}>{item === "sub" ? languageChipLabel("sub") : languageChipLabel("dub")}</Text></Pressable>; }) : null}
        </View>
        <View style={styles.th3Servers}>
          {activeProviders.map((provider, index) => { const active = index === serverIndex; return <Pressable key={provider.id} accessibilityRole="button" accessibilityLabel={`Server: ${provider.label}${active ? " (selected)" : ""}`} accessibilityHint={active ? "Currently active server" : "Switch to this streaming server"} onPress={() => selectServer(index)} style={[styles.th3Server, active && styles.th3ServerActive]}><AppIcon name="layers" size={10} color={active ? nothing.white : nothing.muted} style={{ marginRight: 4 }} /><Text style={[styles.th3ServerText, active && styles.th3ServerTextActive]}>{provider.label}</Text></Pressable>; })}
        </View>
        <View style={styles.th3EpHead}>
          <Text style={styles.th3EpTitle}>{t("player.listOfEpisodes")}</Text>
        </View>
        <View style={styles.th3EpsRow}>
          <AppIcon name="options" size={14} color={nothing.muted} />
          <Text style={styles.th3EpsText}>EPS: {episodePage * EPISODE_PAGE_SIZE + 1}-{Math.min((episodePage + 1) * EPISODE_PAGE_SIZE, filteredEpisodes.length)}</Text>
          <View style={styles.th3EpSearch}><AppIcon name="magnify" size={14} color={nothing.muted} /><TextInput value={episodeSearch} onChangeText={setEpisodeSearch} placeholder="Episode number" placeholderTextColor={nothing.placeholder} style={styles.th3EpSearchInput} returnKeyType="done" autoComplete="off" keyboardType={episodeSearch && /\d/.test(episodeSearch) ? "number-pad" : "default"} /></View>
        </View>
        {episodeQuery.isPending ? <View style={styles.episodeLoading}><ActivityIndicator color={nothing.white} /><Text style={styles.episodeLoadingText}>Loading episodes</Text></View> : filteredEpisodes.length ? <>
          <Animated.View style={[styles.episodeSwipeContainer, { transform: [{ translateX: swipeOffsetX }] }]} {...episodeSwipeResponder.panHandlers}>
            <EpisodeGrid episodes={pagedEpisodes} activeEpisode={episode} totalPages={totalEpisodePages} page={safeEpisodePage} onPageChange={setEpisodePage} onSelect={goToEpisode} onInfo={openEpisodeInfo} totalEpisodeCount={filteredEpisodes.length} />
          </Animated.View>
        </> : <Text style={styles.emptyEpisodeText}>{episodeSearch ? "No episodes match your search." : "No episodes are listed for this title."}</Text>}
      </View>
      <View style={styles.watchCommunitySection}>
        <View style={styles.ratingRow}><Text style={styles.ratingPrompt}>{currentRating ? `${t("player.youRated")} ${currentRating}/10` : t("player.rateEpisode")}</Text><View style={styles.ratingChoices}>{Array.from({ length: 10 }, (_, index) => index + 1).map((score) => <Pressable accessibilityRole="button" key={score} onPress={() => { if (!auth.user) { router.push("/auth" as never); return; } ratings.setRating.mutate({ episode, score }); }} style={[styles.ratingChoice, currentRating >= score && styles.ratingChoiceActive]}><Text style={[styles.ratingChoiceText, currentRating >= score && styles.ratingChoiceTextActive]}>{score}</Text></Pressable>)}</View></View>
        <AnimeComments animeId={animeId} episodeNumber={episode} />
      </View>
    </ScrollView> : null}

    {/* ── Modal Pickers ── */}
    <Modal visible={activePanel === "speed"} transparent animationType="fade"><Pressable accessibilityRole="button" style={styles.modalBackdrop} onPress={() => setActivePanel(null)}><View style={styles.modalSheet}><Text allowFontScaling={false} style={styles.modalTitle}>{t("player.playbackSpeed")}</Text>{[0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0].map((val) => <Pressable accessibilityRole="button" key={val} style={[styles.modalItem, speed === val && styles.modalItemActive]} onPress={() => { setSpeed(val); lockedSpeed.current = val; setActivePanel(null); }}><Text allowFontScaling={false} style={[styles.modalItemText, speed === val && styles.modalItemTextActive]}>{val === 1.0 ? "1.0x (Normal)" : `${val}x`}</Text>{speed === val && <Check size={20} color={nothing.red} weight="bold" />}</Pressable>)}</View></Pressable></Modal>

    <Modal visible={activePanel === "server"} transparent animationType="fade"><Pressable accessibilityRole="button" style={styles.modalBackdrop} onPress={() => setActivePanel(null)}><View style={styles.modalSheet}><Text allowFontScaling={false} style={styles.modalTitle}>{t("player.selectServer")}</Text>{providers.sub.length > 0 && providers.dub.length > 0 ? <View style={styles.languageRow}>{(["sub", "dub"] as Language[]).map((item) => <Pressable accessibilityRole="button" key={item} onPress={() => selectLanguage(item)} style={[styles.language, language === item && styles.languageActive]}><Text allowFontScaling={false} style={[styles.languageText, language === item && styles.languageTextActive]}>{item === "sub" ? languageChipLabel("sub") : languageChipLabel("dub")}</Text></Pressable>)}</View> : null}
      {selectableProviders.length ? selectableProviders.map(({ provider, index }) => <Pressable accessibilityRole="button" key={provider.id} onPress={() => { selectServer(index); setActivePanel(null); }} style={[styles.modalItem, index === serverIndex && styles.modalItemActive]}><Text allowFontScaling={false} style={[styles.modalItemText, index === serverIndex && styles.modalItemTextActive]}>{provider.label}</Text>{index === serverIndex && <Check size={20} color={nothing.red} weight="bold" />}</Pressable>) : <Text style={styles.modalItemSub}>Looking for a working server…</Text>}</View></Pressable></Modal>

    {/* Download sheet: in-app quality picker → queue; progress lives in the
        Downloads hub, never inline in the player. */}
    <DownloadSheet
      visible={downloadSheetOpen}
      onClose={() => setDownloadSheetOpen(false)}
      animeId={animeId}
      episode={episode}
      language={language}
      title={title}
      options={downloadOptions}
      headers={stream?.headers ?? activeProvider?.headers}
      currentQuality={requestedQuality}
      onStarted={onDownloadStarted}
      onError={onDownloadError}
    />

    {/* Chapter List Modal */}
    <Modal visible={activePanel === "chapters" && !playerLocked} transparent animationType="fade"><Pressable accessibilityRole="button" style={styles.modalBackdrop} onPress={() => setActivePanel(null)}><View style={styles.chapterModalSheet}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}><Text allowFontScaling={false} style={styles.modalTitle}>{t("player.chapters")}</Text><Pressable accessibilityRole="button" onPress={() => setActivePanel(null)}><X size={20} color={nothing.muted} weight="bold" /></Pressable></View>
      {duration <= 0 ? <Text style={styles.chapterEmptyText}>No duration data available yet.</Text> : (
        <View style={styles.chapterList}>
          {(() => {
            const chapters: { name: string; startTime: number; endTime: number; kind: SkipKind }[] = [];
            if (skipSegments.intro) chapters.push({ name: "Intro", startTime: skipSegments.intro.startTime, endTime: skipSegments.intro.endTime, kind: "intro" });
            if (skipSegments.outro) chapters.push({ name: "Outro", startTime: skipSegments.outro.startTime, endTime: skipSegments.outro.endTime, kind: "outro" });
            if (chapters.length === 0) return <Text style={styles.chapterEmptyText}>No chapters detected for this episode.</Text>;
            return chapters.sort((a, b) => a.startTime - b.startTime).map((ch) => {
              const isActive = currentTime >= ch.startTime && currentTime < ch.endTime;
              const isPast = currentTime >= ch.endTime;
              const durationSec = ch.endTime - ch.startTime;
              return (
                <Pressable accessibilityRole="button" key={ch.kind} onPress={() => { seekTo(ch.startTime); setActivePanel(null); }} style={[styles.chapterItem, isActive && styles.chapterItemActive, isPast && styles.chapterItemPast]}>
                  <View style={styles.chapterItemLeft}>
                    <View style={[styles.chapterDot, isActive && styles.chapterDotActive, isPast && styles.chapterDotPast]} />
                    <View style={styles.chapterInfo}>
                      <Text style={[styles.chapterName, isActive && styles.chapterNameActive]}>{ch.name}</Text>
                      <Text style={styles.chapterTimestamp}>{formatTime(ch.startTime)} - {formatTime(ch.endTime)}</Text>
                    </View>
                  </View>
                  <View style={styles.chapterItemRight}>
                    <Text style={styles.chapterDuration}>{formatTime(durationSec)}</Text>
                    {isActive ? <Play size={16} color={nothing.red} weight="fill" /> : isPast ? <Check size={16} color={nothing.dim} weight="bold" /> : <CaretRight size={16} color={nothing.muted} weight="bold" />}
                  </View>
                </Pressable>
              );
            });
          })()}
        </View>
      )}
    </View></Pressable></Modal>
  </NativeScreen>;
}

// ── Styles ──
const ps = StyleSheet.create({
  videoShellFullscreen: { position: "absolute", zIndex: 50, elevation: 50, top: 0, right: 0, bottom: 0, left: 0, width: "100%", height: "100%", aspectRatio: undefined, backgroundColor: nothing.black, justifyContent: "center" },
  settingsOverlay: { position: "absolute", zIndex: 4, top: 6, right: 6, bottom: 6, width: 240, maxWidth: "76%", borderRadius: 4, backgroundColor: "rgba(9,9,9,0.92)", overflow: "hidden", borderWidth: 1, borderColor: "rgba(255,255,255,0.08)" },
  settingsHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.06)" },
  settingsHeaderText: { color: nothing.white, fontSize: 11, fontWeight: "800", letterSpacing: 0.3 },
  settingsContent: { padding: 8, paddingBottom: 10, gap: 1 },
  sectionLabel: { color: nothing.red, fontSize: 11, fontWeight: "800", letterSpacing: 0.8, marginTop: 6, marginBottom: 2, textTransform: "uppercase" },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 4, marginTop: 2 },
  chip: { minHeight: 48, paddingHorizontal: 10, borderRadius: 3, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "transparent", alignItems: "center", justifyContent: "center" },
  chipActive: { backgroundColor: nothing.red, borderColor: nothing.red },
  chipText: { color: "rgba(255,255,255,0.85)", fontSize: 11, fontWeight: "700" },
  chipTextActive: { color: nothing.white, fontSize: 11, fontWeight: "700" },
  emptyLine: { color: nothing.muted, fontSize: 11, fontWeight: "500" },
  infoRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 5, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.04)" },
  infoLabel: { color: nothing.muted, fontSize: 11, fontWeight: "600" },
  infoValue: { color: nothing.white, fontSize: 11, fontWeight: "700" },
  diagnosticLine: { color: nothing.muted, fontSize: 11, fontWeight: "600", letterSpacing: 0.2, marginTop: 6 },
  offsetValue: { minHeight: 26, paddingHorizontal: 10, borderRadius: 3, borderWidth: 1, borderColor: "rgba(255,255,255,0.18)", alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.05)" },
  offsetValueText: { color: nothing.white, fontSize: 11, fontWeight: "800", fontVariant: ["tabular-nums"], letterSpacing: 0.3 },
  reportButton: { minHeight: 30, marginTop: 10, borderRadius: 3, borderWidth: 1, borderColor: "rgba(255,77,77,0.55)", alignItems: "center", justifyContent: "center" },
  reportButtonText: { color: nothing.red, fontSize: 11, fontWeight: "800", letterSpacing: 0.5 },
});

const styles = StyleSheet.create({
  fill: { flex: 1 },
  invalidWrap: { flex: 1, alignItems: "flex-start", justifyContent: "center", gap: 12, paddingHorizontal: 24 },
  invalidTitle: { color: nothing.white, fontSize: 20, fontWeight: "900", letterSpacing: -0.4 },
  top: { minHeight: 52, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 10 },
  closeButton: { width: 34, height: 34, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: nothing.line, borderRadius: 6 },
  topCopy: { flex: 1, gap: 2 },
  title: { color: nothing.white, fontSize: 18, fontWeight: "900", lineHeight: 22, letterSpacing: -0.5 },
  episodeLabel: { color: nothing.muted, fontFamily: nothing.mono, fontSize: 11, fontWeight: "800", letterSpacing: 0.8 },
  videoShell: { width: "100%", aspectRatio: 16 / 9, backgroundColor: nothing.black, overflow: "hidden", position: "relative" },
  video: { flex: 1 },
  gestureOverlay: { ...StyleSheet.absoluteFillObject, zIndex: 2 },
  embedChrome: { position: "absolute", top: 0, left: 0, right: 0, zIndex: 5, flexDirection: "row", alignItems: "center", paddingHorizontal: 10, paddingVertical: 8, backgroundColor: "rgba(0,0,0,0.55)" },
  embedFrame: { ...StyleSheet.absoluteFillObject, zIndex: 3, justifyContent: "space-between", paddingHorizontal: 8, paddingVertical: 6 },
  embedChromeGroup: { ...StyleSheet.absoluteFillObject, justifyContent: "space-between", paddingHorizontal: 8, paddingVertical: 6 },
  embedHiddenToggle: { ...StyleSheet.absoluteFillObject, justifyContent: "flex-start", alignItems: "flex-end", paddingHorizontal: 8, paddingVertical: 6 },
  embedShowButton: { width: 30, height: 30, borderRadius: 15, backgroundColor: "rgba(0,0,0,0.55)", borderWidth: 1, borderColor: "rgba(255,255,255,0.2)", justifyContent: "center", alignItems: "center" },
  playerTitleWrap: { flex: 1, flexShrink: 1 },
  embedTopBar: { flexDirection: "row", alignItems: "center", flexWrap: "nowrap", width: "100%" },
  embedBottomDeck: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", width: "100%" },
  embedBottomInfo: { flex: 1, flexShrink: 1, marginRight: 6 },
  embedBottomLabel: { color: "rgba(255,255,255,0.75)", fontSize: 11, fontWeight: "700", letterSpacing: 0.3 },
  miniProgress: { position: "absolute", left: 0, right: 0, bottom: 0, height: 2, backgroundColor: "rgba(255,255,255,0.22)", zIndex: 2 },
  miniProgressBuffered: { position: "absolute", top: 0, left: 0, bottom: 0, backgroundColor: "rgba(255,255,255,0.55)" },
  miniProgressPlayed: { position: "absolute", top: 0, left: 0, bottom: 0, backgroundColor: nothing.red },
  statusToast: { position: "absolute", bottom: 28, alignSelf: "center", zIndex: 14, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 13, paddingVertical: 8, borderRadius: 8, backgroundColor: "rgba(0,0,0,0.82)", borderWidth: 1, borderColor: "rgba(255,255,255,0.14)" },
  statusToastText: { color: nothing.white, fontSize: 11, fontWeight: "600", letterSpacing: 0.2 },
  subtitleWrapper: { ...StyleSheet.absoluteFillObject, justifyContent: "flex-end", alignItems: "center", paddingBottom: 68, zIndex: 1 },
  subtitleWrapperWithControls: { paddingBottom: 144 },
  subtitleWrapperFullscreen: { paddingBottom: 24 },
  // Translucent backdrop so the control layer over ExoPlayer's SurfaceView
  // doesn't render as a black overlay on Android (transparent overlays over
  // SurfaceView render black on many devices).
  controlsBackdrop: { ...StyleSheet.absoluteFillObject, zIndex: 3, justifyContent: "space-between", paddingHorizontal: 8, paddingVertical: 6, backgroundColor: "rgba(0,0,0,0.35)" },
  controlsBackdropFullscreen: { paddingHorizontal: 20, paddingVertical: 12 },
  topBar: { flexDirection: "row", alignItems: "center", flexWrap: "nowrap", width: "100%" },
  playerTitle: { flex: 1, flexShrink: 1, color: nothing.white, fontSize: 13, fontWeight: "600", marginLeft: 8, marginRight: 6 },
  topRightRow: { flexDirection: "row", alignItems: "center", gap: 2, flexShrink: 0 },
  iconButton: { width: 30, height: 30, padding: 2, justifyContent: "center", alignItems: "center", flexShrink: 0 },
  iconButtonActive: { backgroundColor: "rgba(255,77,77,0.15)", borderRadius: 4 },
  orientationBadge: { backgroundColor: "rgba(255,77,77,0.85)", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 3 },
  orientationBadgeText: { color: nothing.white, fontFamily: nothing.mono, fontSize: 11, fontWeight: "900", letterSpacing: 0.5 },
  subPillBadge: { backgroundColor: nothing.red, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, flexShrink: 0 },
  subPillBadgeText: { color: nothing.black, fontSize: 11, fontWeight: "800", letterSpacing: 0.2, textTransform: "uppercase" },
  bottomDeck: { gap: 3, width: "100%" },
  timelineRow: { flexDirection: "row", alignItems: "center", gap: 4, width: "100%" },
  timeLabel: { color: nothing.white, fontSize: 11, fontWeight: "600", minWidth: 34, textAlign: "center", flexShrink: 0, fontVariant: ["tabular-nums"] },
  progressBarTrack: { flex: 1, height: 16, justifyContent: "center" },
  progressBuffered: { position: "absolute", height: 2, backgroundColor: "rgba(255,255,255,0.45)", borderRadius: 1 },
  progressPlayed: { position: "absolute", height: 2, backgroundColor: nothing.red, borderRadius: 1 },
  progressTrackThick: { height: 3, borderRadius: 1.5 },
  scrubberKnob: { position: "absolute", width: 10, height: 10, borderRadius: 5, backgroundColor: nothing.white, marginLeft: -5, top: 3, elevation: 3 },
  scrubberKnobActive: { width: 14, height: 14, borderRadius: 7, marginLeft: -7, top: 1 },
  dragPreview: { position: "absolute", top: -28, marginLeft: -24, backgroundColor: "rgba(0,0,0,0.85)", borderRadius: 5, paddingHorizontal: 7, paddingVertical: 3 },
  dragPreviewText: { color: nothing.white, fontSize: 11, fontWeight: "700", fontVariant: ["tabular-nums"] },
  actionRail: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "nowrap", width: "100%" },
  railSide: { flexDirection: "row", alignItems: "center", gap: 2, flexShrink: 0 },
  railSideRight: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 2, flexShrink: 0 },
  railCenter: { flexDirection: "row", alignItems: "center", gap: 2, flexShrink: 1, justifyContent: "center" },
  railBtn: { width: 32, height: 32, justifyContent: "center", alignItems: "center", flexShrink: 0 },
  railBtnDisabled: { opacity: 0.35 },
  downloadBtn: { width: 32, height: 32, justifyContent: "center", alignItems: "center", flexShrink: 0, gap: 0 },
  bigPlayButton: { width: 48, height: 48, borderRadius: 24, backgroundColor: nothing.white, justifyContent: "center", alignItems: "center", flexShrink: 0, marginHorizontal: 4 },
  bigPlayButtonFullscreen: { width: 56, height: 56, borderRadius: 28 },
  hudBadge: { position: "absolute", top: 20, alignSelf: "center", backgroundColor: "rgba(0,0,0,0.75)", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, flexDirection: "row", alignItems: "center", gap: 5, zIndex: 10 },
  hudPill: { position: "absolute", alignSelf: "center", backgroundColor: "rgba(0,0,0,0.8)", paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, flexDirection: "row", alignItems: "center", gap: 8, zIndex: 10 },
  hudText: { color: nothing.white, fontSize: 12, fontWeight: "700" },
  doubleTapOverlay: { position: "absolute", top: "32%", alignItems: "center", justifyContent: "center", zIndex: 12 },
  doubleTapText: { color: nothing.white, fontSize: 12, fontWeight: "800", marginTop: 3 },
  seekHud: { position: "absolute", top: "38%", alignSelf: "center", alignItems: "center", gap: 2, zIndex: 13, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 8, backgroundColor: "rgba(0,0,0,0.78)", borderWidth: 1, borderColor: "rgba(255,255,255,0.14)" },
  seekHudDelta: { color: nothing.white, fontSize: 18, fontWeight: "900", letterSpacing: -0.3 },
  seekHudTime: { color: nothing.muted, fontFamily: "monospace", fontSize: 11, fontWeight: "700" },
  chapterMarker: { position: "absolute", height: 2, backgroundColor: nothing.white, borderRadius: 1, top: 7 },
  skipButtonOverlay: { position: "absolute", bottom: 120, right: 12, backgroundColor: "rgba(255,255,255,0.92)", paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, flexDirection: "row", alignItems: "center", gap: 4, zIndex: 15, elevation: 6, shadowColor: nothing.black, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 8 },
  upNextCard: { position: "absolute", bottom: 120, right: 12, zIndex: 15, elevation: 6, flexDirection: "row", gap: 8, alignItems: "center", maxWidth: 260, backgroundColor: "rgba(9,9,9,0.88)", borderRadius: 8, padding: 8, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" },
  upNextPoster: { width: 44, height: 62, borderRadius: 4, backgroundColor: nothing.raised },
  upNextCopy: { flex: 1, gap: 3 },
  upNextKicker: { color: nothing.red, fontSize: 11, fontWeight: "800", letterSpacing: 0.6, fontVariant: ["tabular-nums"] },
  upNextTitle: { color: nothing.white, fontSize: 12, fontWeight: "700" },
  upNextRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  upNextPlay: { minHeight: 30, paddingHorizontal: 10, justifyContent: "center", borderRadius: 4, backgroundColor: nothing.red },
  upNextPlayText: { color: nothing.white, fontSize: 11, fontWeight: "800", letterSpacing: 0.3 },
  upNextDismiss: { width: 30, height: 30, alignItems: "center", justifyContent: "center", borderRadius: 4 },
  skipButtonText: { color: nothing.black, fontSize: 11, fontWeight: "800", letterSpacing: 0.3, textTransform: "uppercase" },
  skipCountdown: { color: nothing.muted, fontSize: 11, fontWeight: "700", letterSpacing: 0.2 },
  lockedPill: { position: "absolute", bottom: 32, alignSelf: "center", backgroundColor: "rgba(0,0,0,0.8)", paddingHorizontal: 14, paddingVertical: 7, borderRadius: 8, flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderColor: "rgba(255,255,255,0.15)", zIndex: 15 },
  lockedPillArmed: { borderColor: nothing.red },
  // Transparent overlays over ExoPlayer's SurfaceView render black on Android
  // during buffering — an explicit backdrop keeps the veil from reading as a
  // dead black screen.
  bufferingVeil: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", zIndex: 2, backgroundColor: "rgba(0,0,0,0.40)" },
  lockedText: { color: nothing.white, fontSize: 11, fontWeight: "600" },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.8)", justifyContent: "flex-end" },
  modalSheet: { backgroundColor: "rgba(9,9,9,0.96)", borderTopLeftRadius: 2, borderTopRightRadius: 2, padding: 14, gap: 1, borderWidth: 1, borderColor: "rgba(255,255,255,0.06)" },
  modalTitle: { color: nothing.white, fontSize: 12, fontWeight: "800", letterSpacing: 0.3, marginBottom: 4, textTransform: "uppercase" },
  modalItem: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.04)" },
  modalItemActive: { backgroundColor: "rgba(255,77,77,0.06)" },
  modalItemText: { color: "rgba(255,255,255,0.8)", fontSize: 12, fontWeight: "600" },
  modalItemSub: { color: nothing.muted, fontSize: 11, fontWeight: "600", marginTop: 1 },
  modalItemTextActive: { color: nothing.red, fontWeight: "700" },
  chapterModalSheet: { backgroundColor: "rgba(9,9,9,0.96)", borderTopLeftRadius: 2, borderTopRightRadius: 2, padding: 14, gap: 4, maxHeight: "70%", borderWidth: 1, borderColor: "rgba(255,255,255,0.06)" },
  chapterList: { gap: 1 },
  chapterItem: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 9, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.04)" },
  chapterItemActive: { backgroundColor: "rgba(255,77,77,0.06)" },
  chapterItemPast: { opacity: 0.45 },
  chapterItemLeft: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1 },
  chapterDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: nothing.dim },
  chapterDotActive: { backgroundColor: nothing.red },
  chapterDotPast: { backgroundColor: nothing.green },
  chapterInfo: { gap: 1 },
  chapterName: { color: nothing.white, fontSize: 11, fontWeight: "700" },
  chapterNameActive: { color: nothing.red },
  chapterTimestamp: { color: nothing.muted, fontSize: 11, fontWeight: "500", fontVariant: ["tabular-nums"] },
  chapterItemRight: { flexDirection: "row", alignItems: "center", gap: 6 },
  chapterDuration: { color: nothing.dim, fontSize: 11, fontWeight: "600", fontVariant: ["tabular-nums"] },
  chapterEmptyText: { color: nothing.muted, fontSize: 11, textAlign: "center", paddingVertical: 12 },
  contextActions: { alignSelf: "flex-end", alignItems: "flex-end", gap: 4 },
  videoPlaceholder: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10, backgroundColor: nothing.black },
  thumbnailLoading: { ...StyleSheet.absoluteFillObject, overflow: "hidden", justifyContent: "flex-end", backgroundColor: nothing.black },
  thumbnailLoadingShade: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.32)" },
  thumbnailLoadingContent: { zIndex: 1, gap: 6, padding: 14, paddingTop: 48, backgroundColor: "rgba(9,9,9,0.68)" },
  thumbnailPlay: { width: 34, height: 34, alignItems: "center", justifyContent: "center", backgroundColor: nothing.white, borderRadius: 4 },
  thumbnailEpisode: { color: nothing.muted, fontSize: 11, fontWeight: "800", letterSpacing: 0.5 },
  thumbnailTitle: { color: nothing.white, fontSize: 14, lineHeight: 18, fontWeight: "900" },
  thumbnailStatus: { color: nothing.muted, fontSize: 11, fontWeight: "800", letterSpacing: 0.5 },
  placeholderText: { color: nothing.muted, fontSize: 11, fontWeight: "700", letterSpacing: 0.8 },
  errorText: { color: nothing.red, fontSize: 11, fontWeight: "600", textAlign: "center", paddingHorizontal: 20 },
  pointerBoxNone: { pointerEvents: "box-none" },
  pointerNone: { pointerEvents: "none" },
  th3Section: { gap: 10 },
  th3Watching: { fontSize: 16, fontWeight: "900", letterSpacing: -0.4, textAlign: "center", paddingVertical: 10, marginHorizontal: -14, backgroundColor: nothing.surface, borderBottomWidth: 1, borderBottomColor: nothing.line },
  th3WatchingMuted: { color: nothing.muted, fontSize: 16, fontWeight: "900", letterSpacing: -0.4 },
  th3WatchingWhite: { color: nothing.white, fontSize: 16, fontWeight: "900", letterSpacing: -0.4 },
  th3Tabs: { flexDirection: "row", gap: 16, marginHorizontal: 14, borderBottomWidth: 1, borderBottomColor: nothing.line },
  th3Tab: { flex: 1, alignItems: "center", paddingVertical: 10, borderBottomWidth: 2, borderBottomColor: "transparent", marginBottom: -1 },
  th3TabActive: { borderBottomColor: nothing.red },
  th3TabText: { color: nothing.muted, fontSize: 14, fontWeight: "700" },
  th3TabTextActive: { color: nothing.red, fontWeight: "900" },
  th3TabTextEmpty: { color: nothing.dim },
  th3Servers: { flexDirection: "row", flexWrap: "wrap", gap: 6, paddingVertical: 4, marginHorizontal: 14 },
  th3Server: { flexDirection: "row", alignItems: "center", minHeight: 28, paddingHorizontal: 10, justifyContent: "center", borderRadius: 14, borderWidth: 1, borderColor: nothing.line, backgroundColor: nothing.surface },
  th3ServerActive: { backgroundColor: nothing.red, borderColor: nothing.red },
  th3ServerText: { color: nothing.muted, fontSize: 11, fontWeight: "700", marginLeft: 2 },
  th3ServerTextActive: { color: nothing.white, fontWeight: "900" },
  th3EpHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  th3EpTitle: { color: nothing.white, fontSize: 16, fontWeight: "900", letterSpacing: -0.4 },
  th3EpSearch: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, height: 34, minWidth: 140, borderWidth: 1, borderColor: nothing.line, borderRadius: 8, backgroundColor: nothing.surface },
  th3EpSearchInput: { flex: 1, color: nothing.white, fontSize: 12, paddingVertical: 0 },
  th3EpsRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  th3EpsText: { color: nothing.red, fontFamily: nothing.mono, fontSize: 11, fontWeight: "900", letterSpacing: 0.4 },
  th3EpRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.03)", backgroundColor: nothing.surface },
  th3EpRowActive: { backgroundColor: "rgba(255,77,77,0.10)", borderBottomColor: "rgba(255,77,77,0.35)" },
  th3EpRowNumber: { minWidth: 34, color: nothing.muted, fontFamily: nothing.mono, fontSize: 12, fontWeight: "800", textAlign: "center" },
  th3EpRowText: { color: nothing.white, fontSize: 13, fontWeight: "600", flex: 1 },
  th3EpRowTextActive: { color: nothing.red, fontWeight: "800" },
  th3EpRowFiller: { color: nothing.dim },
  th3EpRowDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: nothing.red },
  resumeBtn: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6, backgroundColor: "rgba(0,0,0,0.7)" },
  resumeBtnText: { color: nothing.white, fontSize: 11, fontWeight: "800", letterSpacing: 0.3 },
  lockedRow: { flex: 1, alignItems: "flex-end", justifyContent: "center" },
  errorBtnRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  errorAction: { paddingHorizontal: 12, paddingTop: 10 },
  errorCard: { gap: 6, padding: 12 },
  errorCopy: { color: nothing.muted, fontSize: 12, lineHeight: 16 },
  scroll: { padding: 14, gap: 12 },
  episodeLoading: { minHeight: 72, alignItems: "center", justifyContent: "center", gap: 7, borderTopWidth: 1, borderTopColor: nothing.line },
  episodeLoadingText: { color: nothing.muted, fontFamily: nothing.mono, fontSize: 11, fontWeight: "900", letterSpacing: 0.7 },
  episodePager: { flexDirection: "row", alignItems: "center", gap: 6 },
  episodePagerButton: { flex: 1, minHeight: 32, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 3 },
  episodePagerDisabled: { opacity: 0.3 },
  episodePagerText: { color: nothing.white, fontSize: 11, fontWeight: "800", letterSpacing: 0.3 },
  episodePagerIndicator: { color: nothing.dim, fontFamily: nothing.mono, fontSize: 11, fontWeight: "800", letterSpacing: 0.3 },
  emptyEpisodeText: { color: nothing.muted, paddingVertical: 14, textAlign: "center", fontSize: 12 },
  swipeHintRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, marginBottom: 2 },
  swipeHintText: { color: nothing.muted, fontFamily: nothing.mono, fontSize: 11, fontWeight: "700", letterSpacing: 0.3 },
  episodeSwipeContainer: { overflow: "hidden" },
  watchCommunitySection: { gap: 10, paddingTop: 2 },
  ratingRow: { gap: 5, paddingVertical: 8, borderTopWidth: 1, borderBottomWidth: 1, borderColor: nothing.line },
  ratingPrompt: { color: nothing.muted, fontFamily: nothing.mono, fontSize: 11, fontWeight: "900", letterSpacing: 0.4, textTransform: "uppercase" },
  ratingChoices: { flexDirection: "row", gap: 3 },
  ratingChoice: { flex: 1, height: 28, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", borderRadius: 3 },
  ratingChoiceActive: { backgroundColor: nothing.red, borderColor: nothing.red },
  ratingChoiceText: { color: nothing.muted, fontFamily: nothing.mono, fontSize: 11, fontWeight: "900" },
  ratingChoiceTextActive: { color: nothing.white },
  languageRow: { flexDirection: "row", gap: 4 },
  language: { minWidth: 48, minHeight: 28, alignItems: "center", justifyContent: "center", paddingHorizontal: 8, borderRadius: 3, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "transparent" },
  languageActive: { borderColor: nothing.red, backgroundColor: "rgba(255,77,77,0.06)" },
  languageDisabled: { opacity: 0.3 },
  languageText: { color: "rgba(255,255,255,0.5)", fontFamily: nothing.mono, fontSize: 11, fontWeight: "900", letterSpacing: 0.2 },
  languageTextActive: { color: nothing.red },
  providerDiscovery: { width: "100%", maxWidth: 260, alignItems: "center", gap: 10 },
  providerDiscoveryCopy: { alignItems: "center", gap: 3 },
  providerDiscoveryTitle: { color: nothing.white, fontFamily: nothing.mono, fontSize: 11, fontWeight: "900", letterSpacing: 1 },
  providerDiscoveryDetail: { color: nothing.muted, fontFamily: nothing.mono, fontSize: 11, fontWeight: "800", letterSpacing: 0.6 },
});

// Memoized: the watch screen re-renders every second (progress clock), and
// re-diffing 50+ episode buttons per tick was the largest avoidable cost.
// Track 5.2: Compact single-column episode list. The old 56×56 square grid
// collapsed into a thick block for long-running shows (50+ eps). Rows are
// full-width, ~44 px tall, with the active episode highlighted and filler
// dimmed — minimal, scannable, works at any episode count.
const EpisodeGrid = memo(function EpisodeGrid({ episodes, activeEpisode, totalPages, page, onPageChange, onSelect, onInfo, totalEpisodeCount = 0 }: { episodes: Episode[]; activeEpisode: number; totalPages: number; page: number; onPageChange: (update: (value: number) => number) => void; onSelect: (n: number) => void; onInfo: (n: number) => void; totalEpisodeCount?: number }) {
  const renderRow = (item: Episode) => {
    const active = item.number === activeEpisode;
    return <Pressable key={item.number} accessibilityRole="button" accessibilityLabel={`Episode ${item.number}${item.title ? `: ${item.title}` : ""}`} accessibilityHint={active ? "Currently playing" : "Double tap to play this episode"} onPress={() => onSelect(item.number)} onLongPress={() => onInfo(item.number)} style={[styles.th3EpRow, active && styles.th3EpRowActive]}>
      <Text style={styles.th3EpRowNumber}>{item.number}</Text>
      <Text style={[styles.th3EpRowText, active ? styles.th3EpRowTextActive : item.isFiller ? styles.th3EpRowFiller : null]}>{item.title ? `Episode ${item.number} · ${item.title}` : `Episode ${item.number}`}</Text>
      {active && <View style={styles.th3EpRowDot} />}
    </Pressable>;
  };
  // For shows with >100 total episodes, use a virtualized FlatList so the list
  // stays fluid. Small episode counts keep the cheaper View.map path.
  if (totalEpisodeCount > 100) {
    return <>
      <FlatList
        data={episodes}
        keyExtractor={(item) => String(item.number)}
        scrollEnabled={false}
        windowSize={3}
        maxToRenderPerBatch={8}
        removeClippedSubviews
        renderItem={({ item }) => renderRow(item)}
      />
      {totalPages > 1 ? <View style={styles.episodePager}><Pressable disabled={page === 0} onPress={() => onPageChange((v) => Math.max(0, v - 1))} accessibilityRole="button" accessibilityLabel="Previous page" accessibilityHint="Shows the previous page of episodes" style={[styles.episodePagerButton, page === 0 && styles.episodePagerDisabled]}><AppIcon name="chevron-left" size={17} color={nothing.white} /><Text style={styles.episodePagerText}>PREV</Text></Pressable><Text style={styles.episodePagerIndicator}>{page + 1} / {totalPages}</Text><Pressable disabled={page >= totalPages - 1} onPress={() => onPageChange((v) => Math.min(totalPages - 1, v + 1))} accessibilityRole="button" accessibilityLabel="Next page" accessibilityHint="Shows the next page of episodes" style={[styles.episodePagerButton, page >= totalPages - 1 && styles.episodePagerDisabled]}><Text style={styles.episodePagerText}>NEXT</Text><AppIcon name="chevron-right" size={17} color={nothing.white} /></Pressable></View> : null}
    </>;
  }
  return <>
    {episodes.map(renderRow)}
    {totalPages > 1 ? <View style={styles.episodePager}><Pressable disabled={page === 0} onPress={() => onPageChange((v) => Math.max(0, v - 1))} accessibilityRole="button" accessibilityLabel="Previous page" accessibilityHint="Shows the previous page of episodes" style={[styles.episodePagerButton, page === 0 && styles.episodePagerDisabled]}><AppIcon name="chevron-left" size={17} color={nothing.white} /><Text style={styles.episodePagerText}>PREV</Text></Pressable><Text style={styles.episodePagerIndicator}>{page + 1} / {totalPages}</Text><Pressable disabled={page >= totalPages - 1} onPress={() => onPageChange((v) => Math.min(totalPages - 1, v + 1))} accessibilityRole="button" accessibilityLabel="Next page" accessibilityHint="Shows the next page of episodes" style={[styles.episodePagerButton, page >= totalPages - 1 && styles.episodePagerDisabled]}><Text style={styles.episodePagerText}>NEXT</Text><AppIcon name="chevron-right" size={17} color={nothing.white} /></Pressable></View> : null}
  </>;
});

function ProviderDiscoveryLoader({ attempt }: { attempt: number }) {
  return <View style={styles.providerDiscovery}>
    <ActivityIndicator size="small" color={nothing.red} />
    <View style={styles.providerDiscoveryCopy}>
      <Text style={styles.providerDiscoveryTitle}>FINDING PROVIDERS</Text>
      <Text style={styles.providerDiscoveryDetail}>CHECKING SERVERS</Text>
    </View>
  </View>;
}
