import { useState } from "react";
import { ActivityIndicator, FlatList, Image, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import { ANIRAKU_AVATARS } from "@/lib/aniraku-avatars";
import { AppIcon } from "@/components/app-icon";
import { nothing } from "@/components/nothing-ui";

/**
 * Themed avatar picker: the same Aniraku avatar set the website uses
 * (Supabase public bucket), saved as the profile's avatar_url. Users can also
 * upload a private avatar that only their own account can load.
 */
export function AvatarPickerSheet({ visible, currentUrl, onClose, onPick, onUpload, onRemove, uploading = false, hasUploaded = false }: {
  visible: boolean;
  currentUrl?: string | null;
  onClose: () => void;
  onPick: (url: string) => void;
  onUpload?: () => void | Promise<void>;
  onRemove?: () => void | Promise<void>;
  uploading?: boolean;
  hasUploaded?: boolean;
}) {
  const [pendingUrl, setPendingUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!pendingUrl || saving) return;
    setSaving(true);
    void Haptics.selectionAsync().catch(() => {});
    try {
      await onPick(pendingUrl);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityRole="button" style={styles.backdrop} onPress={onClose}>
        <Pressable accessibilityRole="button" style={styles.sheet} onPress={() => {}}>
          <Text style={styles.kicker}>PROFILE · AVATAR</Text>
          <Text style={styles.title}>Pick your avatar</Text>
          <Text style={styles.message}>Same set as the Aniraku website — choose once, everywhere.</Text>
          {onUpload ? (
            <>
              <Pressable accessibilityRole="button" accessibilityLabel="Upload your own avatar" disabled={uploading} onPress={() => void onUpload()} style={({ pressed }) => [styles.uploadBtn, (pressed || uploading) && styles.uploadPressed, uploading && styles.uploadDisabled]}>
                {uploading ? <ActivityIndicator size="small" color={nothing.black} /> : <AppIcon name="account-edit-outline" size={17} color={nothing.black} />}
                <Text style={styles.uploadText}>{uploading ? "UPLOADING…" : "UPLOAD YOUR OWN"}</Text>
              </Pressable>
              <Text style={styles.uploadHint}>Private to your account · square crop · max 2 MB</Text>
              {hasUploaded && onRemove ? (
                <Pressable accessibilityRole="button" accessibilityLabel="Remove uploaded avatar" disabled={uploading} onPress={() => void onRemove()} style={({ pressed }) => [styles.removeUpload, pressed && styles.uploadPressed]}>
                  <Text style={styles.removeUploadText}>REMOVE UPLOADED PHOTO</Text>
                </Pressable>
              ) : null}
            </>
          ) : null}
          <FlatList
            data={ANIRAKU_AVATARS}
            keyExtractor={(item) => String(item.id)}
            numColumns={4}
            initialNumToRender={24}
            maxToRenderPerBatch={24}
            windowSize={5}
            removeClippedSubviews
            style={styles.grid}
            contentContainerStyle={styles.gridContent}
            renderItem={({ item }) => {
              const selected = currentUrl === item.url || pendingUrl === item.url;
              return (
                <Pressable accessibilityRole="button" accessibilityLabel={`Avatar ${item.name}`} onPress={() => setPendingUrl(item.url)} style={[styles.cell, selected && styles.cellActive]}>
                  <Image source={{ uri: item.url }} style={styles.avatar} />
                  {selected ? <View style={styles.dot} /> : null}
                </Pressable>
              );
            }}
          />
          <Pressable accessibilityRole="button" accessibilityLabel="Save avatar" onPress={save} disabled={!pendingUrl || saving} style={[styles.save, (!pendingUrl || saving) && styles.saveDisabled]}>
            <Text style={styles.saveText}>{saving ? "SAVING…" : "SAVE AVATAR"}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={onClose} hitSlop={8} style={styles.later}>
            <Text style={styles.laterText}>CANCEL</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.86)", alignItems: "center", justifyContent: "center", padding: 20 },
  sheet: { width: "100%", maxWidth: 420, maxHeight: "92%", borderRadius: 12, borderWidth: 1, borderColor: nothing.line, backgroundColor: nothing.surface, padding: 18, gap: 8 },
  kicker: { color: nothing.muted, fontSize: 11, fontWeight: "800", letterSpacing: 1, fontFamily: nothing.mono },
  title: { color: nothing.white, fontSize: 17, fontWeight: "900", letterSpacing: -0.3 },
  message: { color: nothing.muted, fontSize: 12.5, lineHeight: 18 },
  uploadBtn: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, borderRadius: 8, backgroundColor: nothing.white, marginTop: 4 },
  uploadPressed: { opacity: 0.78 },
  uploadDisabled: { opacity: 0.55 },
  uploadText: { color: nothing.black, fontSize: 11, fontWeight: "900", letterSpacing: 0.7 },
  uploadHint: { color: nothing.dim, fontSize: 10.5, lineHeight: 14, textAlign: "center" },
  removeUpload: { minHeight: 36, alignItems: "center", justifyContent: "center" },
  removeUploadText: { color: nothing.red, fontSize: 10.5, fontWeight: "800", letterSpacing: 0.6 },
  grid: { maxHeight: 320, flexShrink: 1 },
  gridContent: { gap: 10 },
  gridRow: { justifyContent: "space-between" },
  cell: { width: 72, height: 72, borderRadius: 8, borderWidth: 1, borderColor: nothing.line, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  cellActive: { borderColor: nothing.red, borderWidth: 2 },
  avatar: { width: 68, height: 68 },
  dot: { position: "absolute", bottom: 4, right: 4, width: 8, height: 8, borderRadius: 4, backgroundColor: nothing.red },
  save: { minHeight: 48, borderRadius: 8, backgroundColor: nothing.red, alignItems: "center", justifyContent: "center" },
  saveDisabled: { opacity: 0.5 },
  saveText: { color: nothing.black, fontWeight: "900", fontSize: 12, letterSpacing: 0.8 },
  later: { alignItems: "center", paddingVertical: 6 },
  laterText: { color: nothing.dim, fontSize: 11, fontWeight: "800", letterSpacing: 1 },
});
