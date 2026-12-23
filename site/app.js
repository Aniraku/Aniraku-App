(() => {
  "use strict";

  const REPO = "Aniraku/Aniraku-App";
  const RELEASES_API = `https://api.github.com/repos/${REPO}/releases?per_page=100`;
  const RELEASES_PAGE = `https://github.com/${REPO}/releases`;
  const LATEST_PAGE = `https://github.com/${REPO}/releases/latest`;

  const ABI_INFO = {
    universal: { slug: "universal", label: "Universal" },
    arm64: { slug: "arm64", label: "ARM64" },
    arm32: { slug: "arm32", label: "ARM32" },
  };

  // Baked fallback so downloads work when live release data is unavailable (for example API rate limits).
  const FALLBACK_RELEASE = {
    tag_name: "v5.9.6",
    name: "Aniraku V5.9.6",
    html_url: "https://github.com/Aniraku/Aniraku-App/releases/tag/v5.9.6",
    published_at: "2026-12-14T12:29:01Z",
    prerelease: false,
    draft: false,
    body: "touch-seek fixed: scrubbing far ahead no longer restarts the episode at 0:00 when playback recovers from a hiccup, tap-to-seek lands where you tap, and the black overlay lines over the video are gone.",
    assets: [
      {
        name: "aniraku-v5.9.6-arm32.apk",
        size: 34558630,
        browser_download_url: "https://github.com/Aniraku/Aniraku-App/releases/download/v5.9.6/aniraku-v5.9.6-arm32.apk",
      },
      {
        name: "aniraku-v5.9.6-arm64.apk",
        size: 38772480,
        browser_download_url: "https://github.com/Aniraku/Aniraku-App/releases/download/v5.9.6/aniraku-v5.9.6-arm64.apk",
      },
      {
        name: "aniraku-v5.9.6-universal.apk",
        size: 63950579,
        browser_download_url: "https://github.com/Aniraku/Aniraku-App/releases/download/v5.9.6/aniraku-v5.9.6-universal.apk",
      },
    ],
  };

  /* Showcase tabs -------------------------------------------------------- */

  const initShowcase = () => {
    const tabs = [...document.querySelectorAll(".showcase-tab")];
    if (!tabs.length) return;
    const image = document.getElementById("showcase-image");
    const panel = document.getElementById("showcase-panel");
    const fact = document.getElementById("showcase-fact");

    const select = (tab, focus) => {
      tabs.forEach((item) => {
        const active = item === tab;
        item.setAttribute("aria-selected", String(active));
        item.tabIndex = active ? 0 : -1;
      });
      if (image) {
        if (tab.dataset.src) image.src = tab.dataset.src;
        if (tab.dataset.alt) image.alt = tab.dataset.alt;
        if (panel) panel.setAttribute("aria-labelledby", tab.id);
      }
      if (fact) fact.textContent = tab.dataset.fact || "";
      if (focus) tab.focus();
    };

    tabs.forEach((tab, index) => {
      tab.addEventListener("click", () => select(tab, false));
      tab.addEventListener("keydown", (event) => {
        let next = null;
        if (event.key === "ArrowDown" || event.key === "ArrowRight") next = tabs[(index + 1) % tabs.length];
        else if (event.key === "ArrowUp" || event.key === "ArrowLeft") next = tabs[(index - 1 + tabs.length) % tabs.length];
        else if (event.key === "Home") next = tabs[0];
        else if (event.key === "End") next = tabs[tabs.length - 1];
        if (!next) return;
        event.preventDefault();
        select(next, true);
      });
    });
  };

  /* Copy button ---------------------------------------------------------- */

  const initCopy = () => {
    document.querySelectorAll("[data-copy]").forEach((button) => {
      const status = button.parentElement ? button.parentElement.querySelector(".copy-status") : null;
      let timer = 0;
      button.addEventListener("click", async () => {
        const target = document.getElementById(button.dataset.copy);
        if (!target) return;
        const text = target.textContent.trim();
        let copied = false;

        try {
          if (navigator.clipboard && window.isSecureContext) {
            await navigator.clipboard.writeText(text);
            copied = true;
          }
        } catch {
          copied = false;
        }

        if (!copied) {
          const scratch = document.createElement("textarea");
          scratch.value = text;
          scratch.setAttribute("readonly", "");
          scratch.style.position = "fixed";
          scratch.style.opacity = "0";
          document.body.appendChild(scratch);
          scratch.select();
          try {
            copied = document.execCommand("copy");
          } catch {
            copied = false;
          }
          scratch.remove();
        }

        if (!copied) {
          try {
            const range = document.createRange();
            range.selectNodeContents(target);
            const selection = window.getSelection();
            selection.removeAllRanges();
            selection.addRange(range);
          } catch {
            /* Selecting is best-effort on old browsers. */
          }
        }

        button.textContent = copied ? "Copied" : "Copy failed";
        button.toggleAttribute("data-copied", copied);
        button.toggleAttribute("data-failed", !copied);
        if (status) status.textContent = copied ? "Address copied" : "Select the address to copy";

        window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          button.textContent = "Copy address";
          button.removeAttribute("data-copied");
          button.removeAttribute("data-failed");
          if (status) status.textContent = "";
        }, 2200);
      });
    });
  };

  /* Release data --------------------------------------------------------- */

  const formatTag = (tag) => (tag.startsWith("v") ? tag : `v${tag}`);
  const safeHref = (url, fallback) => {
    try {
      const parsed = new URL(url, window.location.href);
      return parsed.protocol === "https:" && parsed.hostname === "github.com" ? parsed.href : fallback;
    } catch {
      return fallback;
    }
  };
  const formatDate = (iso) => {
    if (!iso) return "";
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" }).format(date);
  };
  const formatBytes = (bytes) => {
    if (!Number.isFinite(bytes) || bytes <= 0) return "";
    return `${(bytes / 1048576).toFixed(1)} MB`;
  };
  const excerpt = (body) => {
    if (!body) return "";
    const lines = [];
    for (const raw of String(body).split(/\r?\n/)) {
      const line = raw.trim();
      if (!line) {
        if (lines.length) break;
        continue;
      }
      if (/^#{1,6}\s/.test(line)) {
        if (lines.length) break;
        continue;
      }
      if (/^```/.test(line)) continue;
      lines.push(line);
    }
    const text = lines
      .join(" ")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/[*_`~]+/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (text.length <= 170) return text;
    const cut = text.slice(0, 170);
    const stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
    return stop > 80 ? cut.slice(0, stop + 1) : `${cut.slice(0, 167).trimEnd()}…`;
  };

  const assetsByAbi = (release) => {
    const map = new Map();
    if (!release || !Array.isArray(release.assets)) return map;
    for (const asset of release.assets) {
      const name = String(asset.name || "").toLowerCase();
      if (!name.endsWith(".apk")) continue;
      for (const [abi, info] of Object.entries(ABI_INFO)) {
        if (name.endsWith(`-${info.slug}.apk`)) {
          map.set(abi, asset);
          break;
        }
      }
    }
    return map;
  };

  const abiLabelForAsset = (name) => {
    const lower = String(name || "").toLowerCase();
    for (const info of Object.values(ABI_INFO)) {
      if (lower.endsWith(`-${info.slug}.apk`)) return info.label;
    }
    return "APK";
  };

  const detectAbi = () => {
    const ua = navigator.userAgent || "";
    if (!/Android/i.test(ua)) return "universal";
    if (/\b(x86_64|x86|i686)\b/i.test(ua)) return "universal";
    if (/\b(armv7|armeabi)\b/i.test(ua) && !/arm64|aarch64/i.test(ua)) return "arm32";
    return "arm64";
  };

  const initReleases = () => {
    const statusEl = document.getElementById("release-status");
    const consoleDownload = document.getElementById("console-download");
    const consoleLabel = document.getElementById("console-download-label");
    const consoleFile = document.getElementById("console-file");
    const consoleNotes = document.getElementById("console-notes");
    const releaseList = document.getElementById("release-list");
    const downloadStatus = document.getElementById("download-status");
    const downloadCards = [...document.querySelectorAll("[data-download-abi]")];
    const radios = [...document.querySelectorAll('input[name="abi"]')];

    const state = {
      selectedAbi: "universal",
      latest: null,
      downloadRelease: null,
      assets: new Map(),
      releases: [],
    };

    const detected = detectAbi();
    if (detected) {
      state.selectedAbi = detected;
      const radio = radios.find((item) => item.value === detected);
      if (radio) radio.checked = true;
    }

    const updateConsoleDownload = () => {
      const asset = state.assets.get(state.selectedAbi);
      const label = ABI_INFO[state.selectedAbi].label;
      if (asset) {
        const href = safeHref(asset.browser_download_url, RELEASES_PAGE);
        if (consoleDownload) consoleDownload.href = href;
        if (consoleLabel) consoleLabel.textContent = `Download ${label} APK`;
        if (consoleFile) consoleFile.textContent = `${asset.name} · ${formatBytes(asset.size)}`.trim();
        return;
      }
      const target = state.latest || state.downloadRelease;
      if (consoleDownload) consoleDownload.href = target ? safeHref(target.html_url, RELEASES_PAGE) : LATEST_PAGE;
      if (consoleLabel) consoleLabel.textContent = target ? `Open ${formatTag(target.tag_name)} release` : "Open latest release";
      if (consoleFile) consoleFile.textContent = target ? "No APK asset for this build in the selected release." : "APK links load from GitHub Releases.";
    };

    const updateDownloadCards = () => {
      downloadCards.forEach((card) => {
        const abi = card.dataset.downloadAbi;
        const asset = state.assets.get(abi);
        const nameEl = card.querySelector("[data-asset-name]");
        const actionEl = card.querySelector(".download-action");
        if (asset) {
          card.href = safeHref(asset.browser_download_url, RELEASES_PAGE);
          if (nameEl) nameEl.textContent = `${asset.name}${asset.size ? ` · ${formatBytes(asset.size)}` : ""}`;
          if (actionEl) actionEl.textContent = "Download APK ↓";
        } else {
          const target = state.latest || state.downloadRelease;
          card.href = target ? safeHref(target.html_url, RELEASES_PAGE) : LATEST_PAGE;
          if (nameEl) nameEl.textContent = "No APK asset in this release";
          if (actionEl) actionEl.textContent = "View release ↗";
        }
      });
    };

    const updateVersionText = () => {
      if (!state.latest) return;
      const tag = formatTag(state.latest.tag_name);
      document.querySelectorAll("[data-release-version]").forEach((el) => {
        el.textContent = tag;
      });
    };

    const renderReleaseUI = () => {
      const latest = state.latest;
      const downloadRelease = state.downloadRelease;
      const latestHasAssets = assetsByAbi(latest).size > 0;
      const latestTag = formatTag(latest.tag_name);
      const date = formatDate(latest.published_at);

      updateVersionText();
      updateConsoleDownload();
      updateDownloadCards();

      if (consoleNotes) consoleNotes.href = safeHref(latest.html_url, RELEASES_PAGE);

      if (statusEl) {
        if (latestHasAssets) {
          statusEl.textContent = date ? `Latest build · Published ${date}` : "Latest build";
        } else if (downloadRelease && downloadRelease !== latest) {
          statusEl.textContent = `${latestTag} has no APK assets yet — latest downloadable build is ${formatTag(downloadRelease.tag_name)}.`;
        } else {
          statusEl.textContent = `${latestTag} has no APK assets published yet.`;
        }
      }

      if (downloadStatus) {
        if (!latestHasAssets) {
          downloadStatus.hidden = false;
          downloadStatus.textContent =
            downloadRelease && downloadRelease !== latest
              ? `${latestTag} is published, but its APK assets are not available yet. The download buttons above serve ${formatTag(downloadRelease.tag_name)}, the newest release with APK files.`
              : `${latestTag} is published, but its APK assets are not available yet. Check the release page for updates.`;
        } else {
          downloadStatus.hidden = true;
          downloadStatus.textContent = "";
        }
      }
    };

    const renderArchive = () => {
      if (!releaseList) return;
      releaseList.textContent = "";
      const releases = state.releases;
      const latest = state.latest;
      const latestAssets = assetsByAbi(latest);

      const latestCard = document.createElement("article");
      latestCard.className = "release-latest";

      const top = document.createElement("div");
      top.className = "release-latest-top";

      const headingWrap = document.createElement("div");
      const title = document.createElement("h3");
      title.className = "release-title";
      title.textContent = latest.name || `Aniraku ${formatTag(latest.tag_name)}`;
      headingWrap.append(title);

      const meta = document.createElement("div");
      meta.className = "release-meta";
      const dateText = formatDate(latest.published_at);
      if (dateText) {
        const dateSpan = document.createElement("span");
        dateSpan.textContent = dateText;
        meta.appendChild(dateSpan);
      }
      if (latest.html_url) {
        const ghLink = document.createElement("a");
        ghLink.className = "text-link";
        ghLink.href = safeHref(latest.html_url, RELEASES_PAGE);
        ghLink.textContent = "Open on GitHub →";
        meta.appendChild(ghLink);
      }
      top.append(headingWrap, meta);
      latestCard.appendChild(top);

      const descText = excerpt(latest.body);
      if (descText) {
        const desc = document.createElement("p");
        desc.className = "release-desc";
        desc.textContent = descText;
        latestCard.appendChild(desc);
      }

      if (latestAssets.size) {
        const assetsWrap = document.createElement("div");
        assetsWrap.className = "release-assets";
        [...latestAssets.values()].forEach((asset) => {
          const link = document.createElement("a");
          link.className = "asset-row";
          link.href = safeHref(asset.browser_download_url, RELEASES_PAGE);

          const arch = document.createElement("span");
          arch.className = "asset-arch";
          arch.textContent = abiLabelForAsset(asset.name);

          const name = document.createElement("span");
          name.className = "asset-name";
          name.textContent = asset.name;

          const size = document.createElement("span");
          size.className = "asset-meta";
          size.textContent = formatBytes(asset.size);

          const arrow = document.createElement("span");
          arrow.className = "asset-arrow";
          arrow.setAttribute("aria-hidden", "true");
          arrow.textContent = "↓";

          link.append(arch, name, size, arrow);
          assetsWrap.appendChild(link);
        });
        latestCard.appendChild(assetsWrap);
      } else {
        const empty = document.createElement("p");
        empty.className = "release-empty";
        empty.textContent = "APK assets have not been published for this release yet.";
        if (state.downloadRelease && state.downloadRelease !== latest) {
          empty.textContent += ` The download section currently serves ${formatTag(state.downloadRelease.tag_name)}, the newest release with APK files.`;
        }
        latestCard.appendChild(empty);
      }

      const links = document.createElement("div");
      links.className = "release-links";
      if (latest.html_url) {
        const notes = document.createElement("a");
        notes.className = "text-link";
        notes.href = safeHref(latest.html_url, RELEASES_PAGE);
        notes.textContent = "Release page →";
        links.appendChild(notes);
      }
      const all = document.createElement("a");
      all.className = "text-link";
      all.href = RELEASES_PAGE;
      all.textContent = "All releases on GitHub →";
      links.appendChild(all);
      latestCard.appendChild(links);

      releaseList.appendChild(latestCard);

      const olderReleases = releases.filter((release) => release !== latest);
      if (olderReleases.length) {
        const archive = document.createElement("div");
        archive.className = "release-archive";

        const older = document.createElement("div");
        older.className = "archive-older";
        older.hidden = true;

        olderReleases.forEach((release) => {
          const row = document.createElement("a");
          row.className = "release-row";
          row.href = safeHref(release.html_url, RELEASES_PAGE);

          const left = document.createElement("div");
          const h3 = document.createElement("h3");
          h3.textContent = release.name || `Aniraku ${formatTag(release.tag_name)}`;
          const p = document.createElement("p");
          p.textContent = excerpt(release.body) || "Release notes on GitHub.";
          left.append(h3, p);

          const right = document.createElement("div");
          right.className = "release-row-meta";
          const assets = assetsByAbi(release);
          const count = assets.size;
          const countSpan = document.createElement("span");
          countSpan.textContent = count ? `${count} APK${count === 1 ? "" : "s"}` : "No APK assets";
          const dateSpan = document.createElement("span");
          dateSpan.textContent = formatDate(release.published_at);
          right.append(countSpan, dateSpan);

          row.append(left, right);
          older.appendChild(row);
        });

        const toggle = document.createElement("button");
        toggle.type = "button";
        toggle.className = "btn btn-secondary archive-toggle";
        toggle.textContent = `Show older releases (${olderReleases.length})`;
        toggle.setAttribute("aria-expanded", "false");
        toggle.addEventListener("click", () => {
          const open = older.hidden;
          older.hidden = !open;
          toggle.setAttribute("aria-expanded", String(open));
          toggle.textContent = open ? "Hide older releases" : `Show older releases (${olderReleases.length})`;
        });

        archive.append(older, toggle);
        releaseList.appendChild(archive);
      }
    };

    radios.forEach((radio) => {
      radio.addEventListener("change", () => {
        if (!radio.checked) return;
        state.selectedAbi = radio.value;
        updateConsoleDownload();
      });
    });

    const applyReleases = (data) => {
      if (!Array.isArray(data)) throw new Error("Unexpected release response");
      const releases = data.filter((item) => item && !item.draft && typeof item.tag_name === "string");
      if (!releases.length) throw new Error("No published releases");

      state.releases = releases;
      state.latest = releases.find((item) => !item.prerelease) || releases[0];

      const latestMap = assetsByAbi(state.latest);
      if (latestMap.size) {
        state.downloadRelease = state.latest;
        state.assets = latestMap;
      } else {
        const withAssets = releases.find((item) => assetsByAbi(item).size);
        state.downloadRelease = withAssets || state.latest;
        state.assets = withAssets ? assetsByAbi(withAssets) : new Map();
      }

      renderReleaseUI();
      renderArchive();

      // Prefer the newest downloadable release's tag for the hero/version labels
      // when the latest tag has no APK assets yet.
      if (state.downloadRelease && state.downloadRelease !== state.latest) {
        const tag = formatTag(state.downloadRelease.tag_name);
        document.querySelectorAll("[data-release-version]").forEach((el) => {
          el.textContent = tag;
        });
      }
    };

    applyReleases([FALLBACK_RELEASE]);

    const parseReleaseResponse = (response) => {
      if (!response.ok) throw new Error(`Release data responded ${response.status}`);
      return response.json();
    };

    fetch("./releases.json")
      .then(parseReleaseResponse)
      .catch(() =>
        fetch(RELEASES_API, {
          headers: { Accept: "application/vnd.github+json" },
        }).then(parseReleaseResponse)
      )
      .then(applyReleases)
      .catch(() => {
        if (statusEl) {
          statusEl.textContent = `Bundled release ${formatTag(state.latest.tag_name)} · Published ${formatDate(state.latest.published_at)}`;
        }
      });
  };

  initShowcase();
  initCopy();
  initReleases();
})();
