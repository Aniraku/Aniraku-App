import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [html, script, styles, font] = await Promise.all([
  readFile(new URL("./index.html", import.meta.url), "utf8"),
  readFile(new URL("./app.js", import.meta.url), "utf8"),
  readFile(new URL("./app.css", import.meta.url), "utf8"),
  readFile(new URL("./assets/fonts/ndot-77-latin.woff2", import.meta.url)),
]);

// ─── Support section (Patreon + USDT BEP20; Binance Pay retired) ───
assert.ok(html.includes("https://patreon.com/ShoIslam"));
assert.ok(html.includes("0x4f30f37d12a55245b30e847bad3e2243d87f8377"));
assert.ok(html.includes("BEP20"));
assert.ok(!html.toLowerCase().includes("binance"));
assert.ok(!html.includes("1098400042"));
assert.ok(!html.includes("binance-pay-qr"));
assert.ok(html.includes('data-copy="usdt-address"'));
assert.ok(html.includes('id="usdt-address"'));
assert.match(script, /querySelectorAll\("\[data-copy\]"\)/);

// ─── Docs grid mirrors the repo docs (no dead subdomain) ───
for (const doc of ["PRIVACY.md", "TERMS.md", "DMCA.md", "SECURITY.md", "SUPPORT.md", "CONTRIBUTING.md", "CHANGELOG.md", "LICENSE"]) {
  assert.ok(
    html.includes(`https://github.com/Aniraku/Aniraku-App/blob/main/${doc}`),
    `docs grid links ${doc}`,
  );
}
assert.ok(!html.includes("docs.aniraku.tech"));
assert.ok(!html.includes("AGENTS.md"));

// ─── NDot display font (OFL, local) ───
assert.equal(html.includes("./assets/fonts/ndot-77-latin.woff2"), true);
assert.match(styles, /font-family: "Ndot"/);
assert.match(styles, /--font-display: "Ndot"/);
assert.ok(font.length > 1000, "NDot woff2 present");

// ─── ABI picker + per-arch download cards ───
for (const abi of ["universal", "arm64", "arm32"]) {
  assert.ok(html.includes(`value="${abi}"`), `picker has ${abi}`);
  assert.ok(html.includes(`data-download-abi="${abi}"`), `download card has ${abi}`);
  assert.ok(html.includes(`data-asset-name="${abi}"`), `download filename slot has ${abi}`);
}
assert.match(script, /Aniraku\/Aniraku-App/);
assert.match(script, /"-universal\.apk"|-\$\{info\.slug\}\.apk/);

// ─── Release data: generated releases.json -> API -> baked fallback ───
assert.match(script, /fetch\("\.\/releases\.json"\)/);
assert.match(script, /FALLBACK_RELEASE/);
assert.ok(script.includes("aniraku-v5.9.6-universal.apk"));
assert.ok(script.includes("aniraku-v5.9.6-arm64.apk"));
assert.ok(script.includes("aniraku-v5.9.6-arm32.apk"));
assert.ok(script.includes("archive-older"));
assert.ok(script.includes("archive-toggle"));
assert.ok(styles.includes(".archive-older"));
assert.ok(styles.includes(".archive-toggle"));
assert.ok(styles.includes(".release-links"));

// ─── TrK0-style page structure ───
for (const id of ["features", "inside", "download", "releases", "support", "docs", "faq"]) {
  assert.ok(html.includes(`id="${id}"`), `section #${id}`);
}
assert.ok(html.includes('id="release-status"'));
assert.ok(html.includes('id="console-download"'));
assert.ok(html.includes('id="showcase-image"'));
assert.ok(html.includes('id="download-status"'));
assert.ok(html.includes("site.webmanifest"));

console.log("Aniraku download-site structure, support, docs, fonts and archive checks passed.");
