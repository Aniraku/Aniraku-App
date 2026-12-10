import { useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import * as Clipboard from "expo-clipboard";
import * as WebBrowser from "expo-web-browser";

import { AppIcon } from "@/components/app-icon";
import { DotLabel, nothing, Signal } from "@/components/nothing-ui";
import { NativeScreen } from "@/components/screen";
import {
  DISCORD_URL,
  PATREON_URL,
  SUPPORT_FUNDING_COPY,
  TELEGRAM_URL,
  USDT_ASSET,
  USDT_BEP20_ADDRESS,
  USDT_NETWORK,
  USDT_WARNING,
} from "@/lib/support";

const patreonIcon = require("../assets/images/patreon-icon.png");

export default function SupportScreen() {
  const [message, setMessage] = useState<string | null>(null);

  const openLink = async (url: string, failure: string) => {
    setMessage(null);
    try {
      await WebBrowser.openBrowserAsync(url, { toolbarColor: nothing.black, controlsColor: nothing.white, showTitle: false });
    } catch {
      setMessage(failure);
    }
  };

  const copyText = async (value: string, success: string) => {
    try {
      await Clipboard.setStringAsync(value);
      setMessage(success);
    } catch {
      setMessage("COPY FAILED.");
    }
  };

  return <NativeScreen>
    <View style={styles.top}>
      <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={({ pressed }) => [styles.close, pressed && styles.pressed]}>
        <AppIcon name="arrow-left" size={21} color={nothing.white} />
      </Pressable>
      <View style={styles.titleBlock}>
        <DotLabel tone="signal">COMMUNITY</DotLabel>
        <Text style={styles.title}>Support</Text>
      </View>
    </View>

    {/* Hero */}
    <View style={styles.hero}>
      <Text style={styles.heroTitle}>Keep Aniraku alive.</Text>
      <Text style={styles.heroCopy}>{SUPPORT_FUNDING_COPY}</Text>
    </View>

    {/* Patreon */}
    <View style={styles.methodCard}>
      <View style={styles.methodHeader}>
        <View style={styles.methodIcon}>
          <Image source={patreonIcon} style={styles.patreonIconImage} />
        </View>
        <View style={styles.methodInfo}>
          <Text style={styles.methodTitle}>Patreon</Text>
          <Text style={styles.methodMeta}>Monthly support · Keeps the servers on</Text>
        </View>
        <Signal label="RECURRING" tone="live" />
      </View>
      <View style={styles.methodActions}>
        <Pressable accessibilityRole="link" onPress={() => void openLink(PATREON_URL, "PATREON COULD NOT OPEN.")} style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}>
          <Text style={styles.primaryBtnText}>OPEN PATREON</Text>
          <AppIcon name="open-in-new" size={14} color={nothing.black} />
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => void copyText(PATREON_URL, "PATREON LINK COPIED.")} style={styles.secondaryBtn}>
          <Text style={styles.secondaryBtnText}>COPY LINK</Text>
        </Pressable>
      </View>
    </View>

    {/* USDT — replaces the retired Binance Pay route */}
    <View style={styles.methodCard}>
      <View style={styles.methodHeader}>
        <View style={styles.methodIcon}>
          <Text style={styles.usdtGlyph}>₮</Text>
        </View>
        <View style={styles.methodInfo}>
          <Text style={styles.methodTitle}>{USDT_ASSET}</Text>
          <Text style={styles.methodMeta}>One-time · {USDT_NETWORK}</Text>
        </View>
        <Signal label="NEW" tone="live" />
      </View>
      <View style={styles.addressBox}>
        <Text style={styles.addressLabel}>BEP20 ADDRESS</Text>
        <Text selectable style={styles.addressValue} numberOfLines={1} ellipsizeMode="middle">{USDT_BEP20_ADDRESS}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Copy USDT BEP20 address" onPress={() => void copyText(USDT_BEP20_ADDRESS, "USDT ADDRESS COPIED.")} style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}>
        <AppIcon name="content-copy" size={14} color={nothing.black} />
        <Text style={styles.primaryBtnText}>COPY ADDRESS</Text>
      </Pressable>
      <Text style={styles.warning}>{USDT_WARNING}</Text>
    </View>

    {/* Community */}
    <View style={styles.sectionHeading}>
      <DotLabel>COMMUNITY</DotLabel>
      <Text style={styles.sectionTitle}>Talk to other watchers.</Text>
      <Text style={styles.sectionCopy}>Release news, broken-source reports, and feature requests land here first.</Text>
    </View>
    <View style={styles.communityList}>
      <Pressable accessibilityRole="link" accessibilityLabel="Join the Aniraku Discord" onPress={() => void openLink(DISCORD_URL, "DISCORD COULD NOT OPEN.")} style={({ pressed }) => [styles.communityRow, pressed && styles.pressed]}>
        <View style={styles.communityIcon}><AppIcon name="discord" size={24} color={nothing.white} /></View>
        <View style={styles.communityCopy}>
          <Text style={styles.communityTitle}>Discord</Text>
          <Text style={styles.communityMeta}>Chat, support, watch parties</Text>
        </View>
        <AppIcon name="open-in-new" size={16} color={nothing.muted} />
      </Pressable>
      <Pressable accessibilityRole="link" accessibilityLabel="Join the Aniraku Telegram updates channel" onPress={() => void openLink(TELEGRAM_URL, "TELEGRAM COULD NOT OPEN.")} style={({ pressed }) => [styles.communityRow, pressed && styles.pressed]}>
        <View style={styles.communityIcon}><AppIcon name="telegram" size={24} color={nothing.white} /></View>
        <View style={styles.communityCopy}>
          <Text style={styles.communityTitle}>Telegram</Text>
          <Text style={styles.communityMeta}>Release and maintenance updates</Text>
        </View>
        <AppIcon name="open-in-new" size={16} color={nothing.muted} />
      </Pressable>
    </View>

    {message ? <View style={styles.toast}><Text style={styles.toastText}>{message}</Text></View> : null}

    <Text style={styles.footnote}>Support is voluntary and does not change access to any Aniraku features.</Text>
  </NativeScreen>;
}

const styles = StyleSheet.create({
  top: { minHeight: 82, flexDirection: "row", alignItems: "center", gap: 11 },
  close: { width: 42, height: 42, alignItems: "center", justifyContent: "center", borderRadius: 14, borderWidth: 1, borderColor: nothing.line, backgroundColor: nothing.raised },
  pressed: nothing.pressedSubtle,
  titleBlock: { gap: 2 },
  title: { color: nothing.white, fontFamily: "SpaceGrotesk-SemiBold", fontSize: 25, fontWeight: "900", letterSpacing: -0.65 },

  hero: { gap: 10, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: nothing.line },
  heroTitle: { color: nothing.white, fontSize: 22, fontWeight: "900", letterSpacing: -0.5 },
  heroCopy: { color: nothing.muted, fontSize: 13, lineHeight: 19 },

  methodCard: { gap: 14, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: nothing.line },
  methodHeader: { flexDirection: "row", alignItems: "center", gap: 12 },
  methodIcon: { width: 40, height: 40, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: nothing.raised, borderWidth: 1, borderColor: nothing.line, overflow: "hidden" },
  patreonIconImage: { width: 28, height: 28 },
  usdtGlyph: { color: nothing.white, fontFamily: "SpaceGrotesk-SemiBold", fontSize: 24, fontWeight: "900", lineHeight: 28 },
  methodInfo: { flex: 1 },
  methodTitle: { color: nothing.white, fontFamily: "SpaceGrotesk-SemiBold", fontSize: 15, fontWeight: "800" },
  methodMeta: { color: nothing.muted, fontFamily: "SpaceGrotesk-Regular", fontSize: 11, marginTop: 2 },

  methodActions: { flexDirection: "row", gap: 10 },
  primaryBtn: { flex: 1, minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: nothing.white, borderRadius: 8 },
  primaryBtnText: { color: nothing.black, fontFamily: "SpaceGrotesk-SemiBold", fontSize: 11, fontWeight: "800", letterSpacing: 0.3 },
  secondaryBtn: { minWidth: 90, minHeight: 44, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: nothing.line, borderRadius: 8 },
  secondaryBtnText: { color: nothing.muted, fontFamily: "SpaceGrotesk-Medium", fontSize: 11, fontWeight: "700", letterSpacing: 0.3 },

  addressBox: { width: "100%", padding: 12, borderRadius: 8, backgroundColor: nothing.black, borderWidth: 1, borderColor: nothing.line },
  addressLabel: { color: nothing.dim, fontFamily: "SpaceGrotesk-Medium", fontSize: 11, fontWeight: "800", letterSpacing: 0.8, marginBottom: 6 },
  addressValue: { color: nothing.white, fontFamily: "monospace", fontSize: 12.5, fontWeight: "700" },
  warning: { color: nothing.dim, fontFamily: "SpaceGrotesk-Regular", fontSize: 11, lineHeight: 16 },

  sectionHeading: { gap: 6, paddingTop: 18, paddingBottom: 10 },
  sectionTitle: { color: nothing.white, fontSize: 19, fontWeight: "900", letterSpacing: -0.4 },
  sectionCopy: { color: nothing.muted, fontSize: 12.5, lineHeight: 18 },
  communityList: { borderTopWidth: 1, borderTopColor: nothing.line },
  communityRow: { minHeight: 64, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: nothing.line },
  communityIcon: { width: 42, height: 42, alignItems: "center", justifyContent: "center", borderRadius: 10, borderWidth: 1, borderColor: nothing.line, backgroundColor: nothing.raised },
  communityCopy: { flex: 1, gap: 3 },
  communityTitle: { color: nothing.white, fontSize: 15, fontWeight: "900" },
  communityMeta: { color: nothing.muted, fontSize: 11.5, lineHeight: 16 },

  toast: { alignSelf: "center", paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, backgroundColor: nothing.surface, borderWidth: 1, borderColor: nothing.line },
  toastText: { color: nothing.white, fontFamily: "SpaceGrotesk-Medium", fontSize: 11, fontWeight: "700", letterSpacing: 0.3 },

  footnote: { color: nothing.dim, fontFamily: "SpaceGrotesk-Regular", fontSize: 11, lineHeight: 16, marginTop: 4 },
});
