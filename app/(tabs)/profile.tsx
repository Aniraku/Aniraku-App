import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { useAnirakuAuth } from "@/providers/auth-provider";
import { useWatchStats } from "@/hooks/use-watch-stats";
import { ANIRAKU_AVATARS, avatarUrl, defaultAvatar } from "@/lib/aniraku-avatars";
import { pickAvatarImage, uploadUserAvatar, clearUserAvatar } from "@/lib/user-avatars";
import { AvatarImage } from "@/components/avatar-image";
import { AnirakuMark, DotLabel, NothingButton, nothing, Signal } from "@/components/nothing-ui";
import { NativeHeader, NativeScreen } from "@/components/screen";
import { AppIcon } from "@/components/app-icon";
import { CommunityLinks, showCommunitySheet } from "@/components/community-links";

export default function ProfileScreen() {
  const auth = useAnirakuAuth();
  const stats = useWatchStats();
  const [showAvatars, setShowAvatars] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarMessage, setAvatarMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [nameMessage, setNameMessage] = useState<{ text: string; tone: "ok" | "error" } | null>(null);
  if (auth.loading) return <NativeScreen><NativeHeader eyebrow="PROFILE" title="Your space" /><View style={styles.loading}><AnirakuMark size={42} inverted /><Text style={styles.loadingText}>Opening your profile</Text></View></NativeScreen>;
  if (!auth.user) return <NativeScreen><NativeHeader eyebrow="PROFILE" title="Your space" /><View style={styles.guestHero}><AnirakuMark size={52} inverted /><View style={styles.guestCopy}><Text style={styles.title}>Keep your anime close.</Text><Text style={styles.copy}>Save favorites, continue watching, rate episodes, and keep your preferences on every device.</Text></View><NothingButton label="SIGN IN OR CREATE ACCOUNT" onPress={() => router.push("/auth" as never)} /><Pressable accessibilityRole="link" onPress={() => router.push("/support" as never)} style={styles.guestSupportLink}><Text style={styles.guestSupportText}>Support Aniraku</Text></Pressable><CommunityLinks compact /></View><View style={styles.guestFoot}><View style={styles.footRule} /><Text style={styles.footText}>You can browse and watch as a guest. Sign in whenever you want to keep your place.</Text></View></NativeScreen>;
  const username = auth.profile?.username || auth.user.user_metadata?.username || auth.user.email?.split("@")[0] || "Aniraku member";
  const displayName = auth.profile?.display_name || username;
  const avatar = auth.avatarUrl || avatarUrl(auth.profile?.avatar_url) || defaultAvatar(username.charCodeAt(0)).url;
  const selected = (url: string, name: string) => !auth.avatarUrl && (auth.profile?.avatar_url === url || Boolean(auth.profile?.avatar_url?.endsWith(name)));
  const chooseAvatar = (url: string) => {
    setAvatarMessage(null);
    void auth.updateProfile({ avatar_url: url }).then(() => setAvatarMessage({ text: "Avatar updated", ok: true })).catch(() => setAvatarMessage({ text: "Could not save your avatar. Try again.", ok: false }));
  };
  const uploadAvatar = async () => {
    if (!auth.user || uploadingAvatar) return;
    const picked = await pickAvatarImage();
    if (picked.status === "canceled") return;
    if (picked.status === "denied") { setAvatarMessage({ text: "Allow photo access in system settings to upload an avatar.", ok: false }); return; }
    if (picked.status === "unsupported") { setAvatarMessage({ text: "The photo picker is unavailable on this device.", ok: false }); return; }
    setAvatarMessage(null);
    setUploadingAvatar(true);
    try {
      await uploadUserAvatar(auth.user.id, picked.uri);
      await auth.updateProfile({ avatar_url: null });
      await auth.refreshAvatar();
      setAvatarMessage({ text: "Private avatar uploaded — synced to your signed-in devices.", ok: true });
    } catch (error) {
      setAvatarMessage({ text: error instanceof Error ? error.message : "Could not upload your avatar.", ok: false });
    } finally {
      setUploadingAvatar(false);
    }
  };
  const removeUploadedAvatar = async () => {
    if (!auth.user || uploadingAvatar) return;
    setUploadingAvatar(true);
    setAvatarMessage(null);
    try {
      await clearUserAvatar(auth.user.id);
      await auth.refreshAvatar();
      setAvatarMessage({ text: "Uploaded photo removed — your public avatar is active again.", ok: true });
    } catch (error) {
      setAvatarMessage({ text: error instanceof Error ? error.message : "Could not remove the uploaded photo.", ok: false });
    } finally {
      setUploadingAvatar(false);
    }
  };
  const startEditName = () => {
    setNameDraft(displayName);
    setNameMessage(null);
    setEditingName(true);
  };
  const cancelEditName = () => {
    setNameDraft("");
    setNameMessage(null);
    setEditingName(false);
  };
  const saveName = async () => {
    const trimmed = nameDraft.trim();
    if (!trimmed) {
      setNameMessage({ text: "Display name cannot be empty.", tone: "error" });
      return;
    }
    if (trimmed === displayName) {
      setEditingName(false);
      return;
    }
    setSavingName(true);
    try {
      await auth.updateProfile({ display_name: trimmed });
      setEditingName(false);
      setNameMessage({ text: "Display name updated", tone: "ok" });
    } catch {
      setNameMessage({ text: "Could not save your display name. Try again.", tone: "error" });
    } finally {
      setSavingName(false);
    }
  };
  return <NativeScreen><NativeHeader eyebrow="PROFILE" title="Your space" />
    <View style={styles.profileHero}><AvatarImage uri={avatar} name={displayName} size={62} /><View style={styles.identity}>{editingName ? <View style={styles.nameEditor}><TextInput value={nameDraft} onChangeText={setNameDraft} editable={!savingName} autoFocus maxLength={40} placeholder="Display name" placeholderTextColor={nothing.placeholder} returnKeyType="done" autoComplete="name" textContentType="name" style={styles.nameInput} onSubmitEditing={() => void saveName()} /><View style={styles.nameActions}><Pressable accessibilityRole="button" accessibilityLabel="Save display name" disabled={savingName} onPress={() => void saveName()} style={({ pressed }) => [styles.nameAction, pressed && styles.pressed]}><Text style={styles.nameActionText}>{savingName ? "Saving…" : "Save"}</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel="Cancel name edit" disabled={savingName} onPress={cancelEditName} style={({ pressed }) => [styles.nameAction, pressed && styles.pressed]}><Text style={[styles.nameActionText, styles.nameActionMuted]}>Cancel</Text></Pressable></View></View> : <Pressable accessibilityRole="button" accessibilityLabel={`Edit display name (${displayName})`} onPress={startEditName} style={({ pressed }) => [styles.nameView, pressed && styles.pressed]}><Text style={styles.title}>{displayName}</Text><AppIcon name="account-edit-outline" size={16} color={nothing.muted} /></Pressable>}<Text style={styles.email} numberOfLines={1}>@{username} · {auth.user.email}</Text>{nameMessage ? <Text style={[styles.nameMessage, nameMessage.tone === "ok" ? styles.nameMessageOk : styles.nameMessageError]}>{nameMessage.text}</Text> : null}</View><Pressable accessibilityRole="button" accessibilityLabel="Choose avatar" onPress={() => setShowAvatars((value) => !value)} style={styles.avatarEdit}><AppIcon name="account-edit-outline" size={18} color={nothing.black} /></Pressable></View>
    <Pressable accessibilityRole="button" onPress={() => setShowAvatars((value) => !value)} style={[styles.avatarCommand, showAvatars && styles.avatarCommandActive]}><View><DotLabel tone={showAvatars ? "live" : "muted"}>ANIRAKU AVATARS</DotLabel><Text style={styles.avatarCommandTitle}>Choose your profile image</Text><Text style={styles.avatarCommandCopy}>Preset community avatars from Aniraku.</Text></View><AppIcon name={showAvatars ? "chevron-up" : "chevron-down"} size={22} color={nothing.white} /></Pressable>
    {showAvatars ? <View style={styles.avatarPanel}>{avatarMessage ? <Text style={[styles.avatarMessage, avatarMessage.ok ? styles.avatarMessageOk : styles.avatarMessageError]}>{avatarMessage.text}</Text> : null}<Pressable accessibilityRole="button" accessibilityLabel="Upload your own avatar" disabled={uploadingAvatar} onPress={() => void uploadAvatar()} style={({ pressed }) => [styles.avatarUpload, (pressed || uploadingAvatar) && styles.pressed]}><AppIcon name="account-edit-outline" size={16} color={nothing.black} /><Text style={styles.avatarUploadText}>{uploadingAvatar ? "UPLOADING…" : "UPLOAD YOUR OWN · PRIVATE"}</Text></Pressable><Text style={styles.avatarUploadHint}>Square crop · max 2 MB · visible only to your account</Text>{auth.avatarUrl ? <Pressable accessibilityRole="button" accessibilityLabel="Remove uploaded avatar" disabled={uploadingAvatar} onPress={() => void removeUploadedAvatar()} style={({ pressed }) => [styles.avatarRemove, pressed && styles.pressed]}><Text style={styles.avatarRemoveText}>REMOVE UPLOADED PHOTO</Text></Pressable> : null}<View style={styles.avatarGrid}>{ANIRAKU_AVATARS.map((item) => <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`Choose avatar ${item.id + 1}`} onPress={() => chooseAvatar(item.url)} style={[styles.avatarChoice, selected(item.url, item.name) && styles.avatarChoiceActive]}><AvatarImage uri={item.url} name={item.name} fill /></Pressable>)}</View></View> : null}
    <View style={styles.statsSection}><DotLabel>Your stats</DotLabel><Text style={styles.statsHeading}>Your watching story</Text>{stats.totalEpisodesWatched > 0 ? <><View style={styles.statsGrid}><View style={styles.statCard}><Text style={styles.statValue}>{stats.totalHoursWatched}</Text><Text style={styles.statLabel}>Hours Watched</Text></View><View style={styles.statCard}><Text style={styles.statValue}>{stats.totalEpisodesWatched}</Text><Text style={styles.statLabel}>Episodes</Text></View><View style={styles.statCard}><Text style={styles.statValue}>{stats.uniqueAnimeWatched}</Text><Text style={styles.statLabel}>Anime</Text></View><View style={styles.statCard}><Text style={styles.statValue}>{stats.currentStreakDays}</Text><Text style={styles.statLabel}>Day Streak</Text></View></View>{stats.favoriteAnime.length ? <View style={styles.favSection}><DotLabel>TOP ANIME</DotLabel><View style={styles.favList}>{stats.favoriteAnime.map((item) => <Pressable key={item.animeId} accessibilityRole="button" onPress={() => router.push(`/anime/${item.animeId}` as never)} style={({ pressed }) => [styles.favRow, pressed && styles.pressed]}><Text style={styles.favTitle} numberOfLines={1}>{item.title}</Text><Text style={styles.favMeta}>{item.episodes} EP watched</Text></Pressable>)}</View></View> : null}</> : <View style={styles.statsEmpty}><Text style={styles.statsEmptyText}>Watch your first episode to start tracking. Hours, streaks, and your top anime show up here as soon as you press play.</Text><Pressable accessibilityRole="button" accessibilityLabel="Browse the catalog" onPress={() => router.push("/catalog" as never)} style={({ pressed }) => [styles.statsEmptyCta, pressed && styles.pressed]}><Text style={styles.statsEmptyCtaText}>Browse the catalog</Text></Pressable></View>}</View>
    <View style={styles.commandGrid}><Pressable accessibilityRole="button" onPress={() => router.push("/library" as never)} style={({ pressed }) => [styles.command, pressed && styles.pressed]}><AppIcon name="bookmark-multiple-outline" size={24} color={nothing.white} /><Text style={styles.commandTitle}>Library</Text><Text style={styles.commandCopy}>History, saved anime, alerts</Text><Text style={styles.commandArrow}>↗</Text></Pressable><Pressable accessibilityRole="button" onPress={() => router.push("/settings" as never)} style={({ pressed }) => [styles.command, pressed && styles.pressed]}><AppIcon name="cog-outline" size={24} color={nothing.white} /><Text style={styles.commandTitle}>Settings</Text><Text style={styles.commandCopy}>Account and playback</Text><Text style={styles.commandArrow}>↗</Text></Pressable></View><Pressable accessibilityRole="button" onPress={() => router.push("/support" as never)} style={({ pressed }) => [styles.supportCommand, pressed && styles.pressed]}><View style={styles.supportIcon}><AppIcon name="heart-outline" size={21} color={nothing.black} /></View><View style={styles.supportCopy}><DotLabel>Community support</DotLabel><Text style={styles.supportTitle}>Support Aniraku</Text><Text style={styles.supportDetail}>Patreon and optional USDT BEP20</Text></View><AppIcon name="chevron-right" size={22} color={nothing.white} /></Pressable><Pressable accessibilityRole="button" accessibilityLabel="Open Discord and Telegram links" onPress={showCommunitySheet} style={({ pressed }) => [styles.supportCommand, pressed && styles.pressed]}><View style={styles.supportIcon}><AppIcon name="community" size={21} color={nothing.black} /></View><View style={styles.supportCopy}><DotLabel>Community</DotLabel><Text style={styles.supportTitle}>Discord &amp; Telegram</Text><Text style={styles.supportDetail}>Release notes, source reports, and watch parties</Text></View><AppIcon name="chevron-right" size={22} color={nothing.white} /></Pressable><NothingButton label="SIGN OUT" variant="danger" onPress={() => { setNameMessage(null); setAvatarMessage(null); void auth.signOut(); }} /><View style={styles.syncFoot}><Signal label="Up to date" tone="positive" /><Text style={styles.copy}>Your saved anime and progress are ready wherever you sign in.</Text></View></NativeScreen>;
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 }, loadingText: { color: nothing.muted, fontWeight: "800", letterSpacing: 1, fontSize: 11 }, guestHero: { minHeight: 342, paddingVertical: 12, justifyContent: "space-between", gap: 18 }, guestCopy: { gap: 9 }, title: { color: nothing.white, fontSize: 29, fontWeight: "900", lineHeight: 34, letterSpacing: -0.9 }, copy: { color: nothing.muted, fontSize: 13, lineHeight: 19 }, guestSupportLink: { minHeight: 44, justifyContent: "center" }, guestSupportText: { color: nothing.muted, fontSize: 13, fontWeight: "700" }, guestFoot: { gap: 8 }, footRule: { height: 1, backgroundColor: nothing.line }, footText: { color: nothing.muted, fontSize: 12, lineHeight: 18, maxWidth: 285 }, profileHero: { minHeight: 128, flexDirection: "row", alignItems: "center", gap: 14, paddingBottom: 18, borderBottomWidth: 1, borderBottomColor: nothing.line }, avatar: { width: 62, height: 62, borderRadius: 4, backgroundColor: nothing.raised }, identity: { flex: 1, gap: 6 }, email: { color: nothing.muted, fontSize: 12 }, avatarEdit: { width: 44, height: 44, alignItems: "center", justifyContent: "center", backgroundColor: nothing.white, borderRadius: 4 }, avatarCommand: { minHeight: 86, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 15, borderBottomWidth: 1, borderBottomColor: nothing.line }, avatarCommandActive: { borderBottomColor: nothing.red }, avatarCommandTitle: { marginTop: 4, color: nothing.white, fontSize: 16, fontWeight: "900" }, avatarCommandCopy: { marginTop: 3, color: nothing.muted, fontSize: 11 }, avatarPanel: { paddingVertical: 15, borderBottomWidth: 1, borderBottomColor: nothing.line }, avatarMessage: { marginBottom: 10, fontSize: nothing.type.status, fontWeight: "600" }, avatarUpload: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, borderRadius: 8, backgroundColor: nothing.white, marginBottom: 6 }, avatarUploadText: { color: nothing.black, fontSize: 11, fontWeight: "900", letterSpacing: 0.6 }, avatarUploadHint: { color: nothing.dim, fontSize: 10.5, lineHeight: 14, textAlign: "center", marginBottom: 10 }, avatarRemove: { minHeight: 34, alignItems: "center", justifyContent: "center", marginBottom: 6 }, avatarRemoveText: { color: nothing.red, fontSize: 10.5, fontWeight: "800", letterSpacing: 0.6 }, avatarGrid: { flexDirection: "row", flexWrap: "wrap", gap: 9 }, avatarChoice: { width: "20%", aspectRatio: 1, borderWidth: 2, borderColor: "transparent", borderRadius: 5, overflow: "hidden", backgroundColor: nothing.raised }, avatarChoiceActive: { borderColor: nothing.red }, avatarImage: { width: "100%", height: "100%" }, statsSection: { paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: nothing.line, gap: 12 }, statsHeading: { color: nothing.white, fontSize: 18, fontWeight: "900", marginTop: 4 }, statsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 }, statCard: { flex: 1, minWidth: "45%", paddingVertical: 14, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: nothing.line, backgroundColor: nothing.surface, alignItems: "center", gap: 4 }, statValue: { color: nothing.white, fontSize: 28, fontWeight: "900", letterSpacing: -0.8 }, statLabel: { color: nothing.muted, fontFamily: nothing.mono, fontSize: nothing.type.utility, fontWeight: "700", letterSpacing: 0.3 }, favSection: { gap: 8, marginTop: 4 }, favList: { gap: 0 }, favRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: nothing.line }, favTitle: { flex: 1, color: nothing.white, fontSize: 13, fontWeight: "800" }, favMeta: { color: nothing.muted, fontFamily: nothing.mono, fontSize: 11, fontWeight: "700" }, commandGrid: { flexDirection: "row", gap: 18 }, command: { flex: 1, minHeight: 142, paddingVertical: 10, justifyContent: "flex-end", gap: 5, borderBottomWidth: 1, borderBottomColor: nothing.line }, commandTitle: { color: nothing.white, fontSize: 18, fontWeight: "900" }, commandCopy: { color: nothing.muted, fontSize: 11, lineHeight: 15 }, commandArrow: { position: "absolute", top: 11, right: 0, color: nothing.muted, fontSize: 17, fontWeight: "900" }, supportCommand: { minHeight: 76, flexDirection: "row", alignItems: "center", gap: 11, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: nothing.line }, supportIcon: { width: 42, height: 42, alignItems: "center", justifyContent: "center", borderRadius: 4, backgroundColor: nothing.white }, supportCopy: { flex: 1, gap: 3 }, supportTitle: { color: nothing.white, fontSize: 16, fontWeight: "900" }, supportDetail: { color: nothing.muted, fontSize: 11 }, syncFoot: { gap: 7 }, nameView: { flexDirection: "row", alignItems: "center", gap: 8 }, nameEditor: { gap: 8 }, nameInput: { minHeight: 44, color: nothing.white, fontSize: 24, fontWeight: "900", letterSpacing: -0.9, borderBottomWidth: 1, borderBottomColor: nothing.red }, nameActions: { flexDirection: "row", gap: 12 }, nameAction: { minHeight: 44, paddingHorizontal: 14, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: nothing.line, borderRadius: 6 }, nameActionText: { color: nothing.white, fontSize: nothing.type.status, fontWeight: "700", letterSpacing: 0.1 }, nameActionMuted: { color: nothing.muted }, nameMessage: { fontSize: nothing.type.status, fontWeight: "600" }, nameMessageOk: { color: nothing.green }, nameMessageError: { color: nothing.red }, avatarMessageOk: { color: nothing.green }, avatarMessageError: { color: nothing.red }, statsEmpty: { gap: 10, paddingVertical: 4 }, statsEmptyText: { color: nothing.muted, fontSize: 13, lineHeight: 19, maxWidth: 300 }, statsEmptyCta: { minHeight: 48, alignSelf: "flex-start", paddingHorizontal: 14, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: nothing.line, borderRadius: 8 }, statsEmptyCtaText: { color: nothing.white, fontFamily: nothing.mono, fontSize: nothing.type.status, fontWeight: "700", letterSpacing: 0.3 }, pressed: nothing.pressedSubtle,
});
