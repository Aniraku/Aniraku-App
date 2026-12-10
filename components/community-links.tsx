import { Pressable, StyleSheet, Text, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { AppIcon } from "@/components/app-icon";
import { showChoiceSheet } from "@/components/choice-sheet";
import { nothing } from "@/components/nothing-ui";
import { DISCORD_URL, TELEGRAM_URL } from "@/lib/support";

/** Opens a community link in the in-app browser; failures stay silent. */
export async function openCommunityLink(url: string): Promise<void> {
  try {
    await WebBrowser.openBrowserAsync(url, {
      toolbarColor: nothing.black,
      controlsColor: nothing.white,
      showTitle: false,
    });
  } catch {
    // The URL is public and stable; a failed browser handoff needs no modal.
  }
}

export function showCommunitySheet(): void {
  showChoiceSheet({
    kicker: "COMMUNITY",
    title: "Aniraku community",
    message: "Release notes, source reports, and watch parties.",
    options: [
      { key: "discord", label: "Discord — chat and support", icon: "discord", onPress: () => void openCommunityLink(DISCORD_URL) },
      { key: "telegram", label: "Telegram — release updates", icon: "telegram", onPress: () => void openCommunityLink(TELEGRAM_URL) },
      { key: "cancel", label: "Cancel", variant: "muted" },
    ],
  });
}

/** Header-sized community button — always visible, signed in or guest. */
export function CommunityAction() {
  return <Pressable
    accessibilityRole="button"
    accessibilityLabel="Community links"
    accessibilityHint="Opens Discord and Telegram"
    onPress={showCommunitySheet}
    style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
  >
    <AppIcon name="community" size={20} color={nothing.white} />
  </Pressable>;
}

/**
 * Two quiet community cards for Home, or a single inline line for Profile.
 * No banners, no gradients — the same surface/line language as the rest of
 * the app.
 */
export function CommunityLinks({ compact = false }: { compact?: boolean }) {
  if (compact) {
    return <View style={styles.inlineRow}>
      <Pressable accessibilityRole="link" accessibilityLabel="Join the Aniraku Discord" onPress={() => void openCommunityLink(DISCORD_URL)} style={({ pressed }) => [styles.inlineLink, pressed && styles.pressedSubtle]}>
        <AppIcon name="discord" size={15} color={nothing.muted} />
        <Text style={styles.inlineText}>Discord</Text>
      </Pressable>
      <Text style={styles.inlineDot}>·</Text>
      <Pressable accessibilityRole="link" accessibilityLabel="Join the Aniraku Telegram updates channel" onPress={() => void openCommunityLink(TELEGRAM_URL)} style={({ pressed }) => [styles.inlineLink, pressed && styles.pressedSubtle]}>
        <AppIcon name="telegram" size={15} color={nothing.muted} />
        <Text style={styles.inlineText}>Telegram</Text>
      </Pressable>
    </View>;
  }

  return <View style={styles.grid}>
    <Pressable accessibilityRole="link" accessibilityLabel="Join the Aniraku Discord" onPress={() => void openCommunityLink(DISCORD_URL)} style={({ pressed }) => [styles.card, pressed && styles.pressedSubtle]}>
      <View style={styles.cardTop}>
        <View style={styles.cardIcon}><AppIcon name="discord" size={19} color={nothing.white} /></View>
        <AppIcon name="open-in-new" size={13} color={nothing.dim} />
      </View>
      <Text style={styles.cardTitle}>Discord</Text>
      <Text style={styles.cardMeta}>Chat and support</Text>
    </Pressable>
    <Pressable accessibilityRole="link" accessibilityLabel="Join the Aniraku Telegram updates channel" onPress={() => void openCommunityLink(TELEGRAM_URL)} style={({ pressed }) => [styles.card, pressed && styles.pressedSubtle]}>
      <View style={styles.cardTop}>
        <View style={styles.cardIcon}><AppIcon name="telegram" size={19} color={nothing.white} /></View>
        <AppIcon name="open-in-new" size={13} color={nothing.dim} />
      </View>
      <Text style={styles.cardTitle}>Telegram</Text>
      <Text style={styles.cardMeta}>Release updates</Text>
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  iconButton: { width: 42, height: 42, borderRadius: 8, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: nothing.line, backgroundColor: "transparent" },
  pressed: nothing.pressed,
  pressedSubtle: nothing.pressedSubtle,

  grid: { flexDirection: "row", gap: 10 },
  card: { flex: 1, minHeight: 98, padding: 12, borderRadius: 8, borderWidth: 1, borderColor: nothing.line, backgroundColor: nothing.surface, justifyContent: "space-between", gap: 10 },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  cardIcon: { width: 34, height: 34, borderRadius: 8, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: nothing.line, backgroundColor: nothing.raised },
  cardTitle: { color: nothing.white, fontSize: 14, fontWeight: "900", letterSpacing: -0.2 },
  cardMeta: { color: nothing.muted, fontSize: 11, lineHeight: 15 },

  inlineRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, minHeight: 44 },
  inlineLink: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, paddingHorizontal: 4 },
  inlineText: { color: nothing.muted, fontSize: 12.5, fontWeight: "700" },
  inlineDot: { color: nothing.dim, fontSize: 12 },
});
