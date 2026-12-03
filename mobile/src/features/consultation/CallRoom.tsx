/**
 * The video call itself, on the 100ms React Native SDK (the web embeds 100ms Prebuilt in an iframe:
 * src/app/consultation/[appointmentId]/components/ConsultationRoom.tsx). The backend returns a Prebuilt
 * link with the role's room code; we turn the code into a token on the phone (getAuthTokenByRoomCode),
 * join, and draw the doctor full screen with the patient in a small tile. Controls: microphone, camera,
 * flip camera, leave. The SDK always leaves the room and is destroyed when this unmounts (Leave, Back,
 * the call ending, or the app closing the screen), so the camera and microphone never stay on.
 * States shown: connecting, waiting for the doctor, reconnecting, the doctor's camera off.
 */

import {
  HMSConfig,
  HMSPeerUpdate,
  HMSSDK,
  HMSTrackType,
  HMSTrackUpdate,
  HMSUpdateListenerActions,
  HMSVideoViewMode,
  type HMSException,
  type HMSLocalPeer,
  type HMSPeer,
  type HMSTrack,
} from "@100mslive/react-native-hms";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, PermissionsAndroid, Platform, Pressable, StyleSheet, View, type Permission } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { Text, color, radius, space, TAP } from "@m/kit";

type Remote = { peerId: string; name: string; trackId: string | null; videoOn: boolean };
type Status = "connecting" | "live" | "reconnecting";

/** 100ms codes for a camera or microphone the phone refused (3001 capture device, 3011 permission). */
const PERMISSION_CODES = new Set([3001, 3011]);
const isPermissionError = (e: HMSException) =>
  PERMISSION_CODES.has(Number(e.code)) || /permission|not authori[sz]ed|denied/i.test(`${e.description ?? ""} ${e.message ?? ""}`);

export function CallRoom({
  roomCode,
  userId,
  username,
  onLeave,
  onEnded,
  onPermissionDenied,
  onFailed,
}: {
  roomCode: string;
  userId?: string;
  username: string;
  /** the patient pressed Leave */
  onLeave: () => void;
  /** the doctor ended the call (or removed the patient) */
  onEnded: () => void;
  onPermissionDenied: () => void;
  /** the room could not be joined, or dropped for good: a sentence to show */
  onFailed: (message: string) => void;
}) {
  const hmsRef = useRef<HMSSDK | null>(null);
  const localPeer = useRef<HMSLocalPeer | null>(null);
  const [hms, setHms] = useState<HMSSDK | null>(null);
  const [status, setStatus] = useState<Status>("connecting");
  const [localTrackId, setLocalTrackId] = useState<string | null>(null);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [front, setFront] = useState(true);
  const [remotes, setRemotes] = useState<Remote[]>([]);
  // the parent's callbacks change on every render; the SDK listeners read the latest through a ref
  const handlers = useRef({ onEnded, onPermissionDenied, onFailed });
  handlers.current = { onEnded, onPermissionDenied, onFailed };

  useEffect(() => {
    let cancelled = false;

    const upsert = (peer: HMSPeer, change: Partial<Remote>) =>
      setRemotes((list) => {
        const found = list.find((r) => r.peerId === peer.peerID);
        if (found) return list.map((r) => (r.peerId === peer.peerID ? { ...r, ...change } : r));
        return [...list, { peerId: peer.peerID, name: peer.name ?? "Your doctor", trackId: null, videoOn: false, ...change }];
      });

    const onJoin = async ({ room }: { room: { localPeer: HMSLocalPeer } }) => {
      if (cancelled) return;
      localPeer.current = room.localPeer;
      setStatus("live");
      const video = room.localPeer?.localVideoTrack();
      setLocalTrackId(video?.trackId ?? null);
      setCamOn(!!video && !video.isMute());
      setMicOn(!(room.localPeer?.localAudioTrack()?.isMute() ?? false));
      const peers = await hmsRef.current?.getRemotePeers().catch(() => [] as HMSPeer[]);
      if (cancelled || !peers) return;
      peers.forEach((peer) => {
        const track = peer.videoTrack;
        upsert(peer, { trackId: track?.trackId ?? null, videoOn: !!track && !track.isMute() });
      });
    };

    const onPeer = ({ peer, type }: { peer: HMSPeer; type: HMSPeerUpdate }) => {
      if (peer.isLocal) return;
      if (type === HMSPeerUpdate.PEER_JOINED) upsert(peer, {});
      if (type === HMSPeerUpdate.PEER_LEFT) setRemotes((list) => list.filter((r) => r.peerId !== peer.peerID));
    };

    const onTrack = ({ peer, track, type }: { peer: HMSPeer; track: HMSTrack; type: HMSTrackUpdate }) => {
      if (peer.isLocal) {
        if (track.type === HMSTrackType.VIDEO) {
          if (type === HMSTrackUpdate.TRACK_ADDED) setLocalTrackId(track.trackId);
          if (type === HMSTrackUpdate.TRACK_REMOVED) setLocalTrackId(null);
          if (type === HMSTrackUpdate.TRACK_MUTED) setCamOn(false);
          if (type === HMSTrackUpdate.TRACK_UNMUTED) setCamOn(true);
        } else {
          if (type === HMSTrackUpdate.TRACK_MUTED) setMicOn(false);
          if (type === HMSTrackUpdate.TRACK_UNMUTED) setMicOn(true);
        }
        return;
      }
      if (track.type !== HMSTrackType.VIDEO) return;
      if (type === HMSTrackUpdate.TRACK_ADDED) upsert(peer, { trackId: track.trackId, videoOn: !track.isMute() });
      if (type === HMSTrackUpdate.TRACK_REMOVED) upsert(peer, { trackId: null, videoOn: false });
      if (type === HMSTrackUpdate.TRACK_MUTED) upsert(peer, { videoOn: false });
      if (type === HMSTrackUpdate.TRACK_UNMUTED) upsert(peer, { trackId: track.trackId, videoOn: true });
    };

    const onError = (error: HMSException) => {
      if (cancelled) return;
      if (isPermissionError(error)) {
        handlers.current.onPermissionDenied();
        return;
      }
      if (error.isTerminal)
        handlers.current.onFailed("The call dropped and could not reconnect. Check your internet connection and join again.");
    };

    const onPermissionsRequested = async (data: { permissions: string[] }) => {
      // Android: 100ms asks us to request what it needs, then to say we did
      const result = await PermissionsAndroid.requestMultiple(data.permissions as Permission[]).catch(() => null);
      // only the camera and microphone are needed; a refused Bluetooth prompt (no headset) must not end the call
      const needed = [PermissionsAndroid.PERMISSIONS.CAMERA, PermissionsAndroid.PERMISSIONS.RECORD_AUDIO];
      const granted = !!result && needed.every((p) => !(p in result) || result[p as Permission] === PermissionsAndroid.RESULTS.GRANTED);
      if (!granted) {
        handlers.current.onPermissionDenied();
        return;
      }
      await hmsRef.current?.setPermissionsAcceptedOnAndroid().catch(() => {});
    };

    (async () => {
      const sdk = await HMSSDK.build({ haltPreviewJoinForPermissionsRequestOnAndroid: Platform.OS === "android" });
      if (cancelled) {
        sdk.destroy().catch(() => {});
        return;
      }
      hmsRef.current = sdk;
      setHms(sdk);
      sdk.setAlwaysScreenOn(true).catch(() => {});
      sdk.addEventListener(HMSUpdateListenerActions.ON_JOIN, onJoin);
      sdk.addEventListener(HMSUpdateListenerActions.ON_PEER_UPDATE, onPeer);
      sdk.addEventListener(HMSUpdateListenerActions.ON_TRACK_UPDATE, onTrack);
      sdk.addEventListener(HMSUpdateListenerActions.ON_ERROR, onError);
      sdk.addEventListener(HMSUpdateListenerActions.RECONNECTING, () => !cancelled && setStatus("reconnecting"));
      sdk.addEventListener(HMSUpdateListenerActions.RECONNECTED, () => !cancelled && setStatus("live"));
      sdk.addEventListener(HMSUpdateListenerActions.ON_REMOVED_FROM_ROOM, () => !cancelled && handlers.current.onEnded());
      if (Platform.OS === "android") sdk.addEventListener(HMSUpdateListenerActions.ON_PERMISSIONS_REQUESTED, onPermissionsRequested);
      const authToken = await sdk.getAuthTokenByRoomCode(roomCode, userId);
      if (cancelled) return;
      await sdk.join(new HMSConfig({ authToken, username }));
    })().catch(() => {
      if (!cancelled) handlers.current.onFailed("The video room could not be opened. Check your internet connection and try again.");
    });

    return () => {
      cancelled = true;
      const sdk = hmsRef.current;
      hmsRef.current = null;
      localPeer.current = null;
      if (!sdk) return;
      sdk.removeAllListeners();
      sdk.setAlwaysScreenOn(false).catch(() => {});
      sdk
        .leave()
        .catch(() => {})
        .finally(() => sdk.destroy().catch(() => {}));
    };
  }, [roomCode, userId, username]);

  const toggleMic = () => {
    const track = localPeer.current?.localAudioTrack();
    if (!track) return;
    track.setMute(micOn);
    setMicOn(!micOn);
  };
  const toggleCam = () => {
    const track = localPeer.current?.localVideoTrack();
    if (!track) return;
    track.setMute(camOn);
    setCamOn(!camOn);
  };
  const flip = () => {
    const track = localPeer.current?.localVideoTrack();
    if (!track || !camOn) return;
    track.switchCamera();
    setFront((f) => !f);
  };

  const HmsView = hms?.HmsView;
  const doctor = remotes[0] ?? null;

  return (
    <View style={styles.room}>
      {/* the doctor, full screen */}
      {HmsView && doctor?.trackId && doctor.videoOn ? (
        <HmsView key={doctor.trackId} trackId={doctor.trackId} style={styles.full} scaleType={HMSVideoViewMode.ASPECT_FILL} />
      ) : (
        <View style={[styles.full, styles.center]}>
          {status === "connecting" ? (
            <Overlay spinner title="Joining the call" body="This can take a few seconds." />
          ) : doctor ? (
            <Overlay title={doctor.name} body="Camera off. You can still talk." />
          ) : (
            <Overlay title="Waiting for your doctor" body="Your doctor joins at the booked time. Stay on this screen." />
          )}
        </View>
      )}

      {status === "reconnecting" ? (
        <SafeAreaView edges={["top"]} style={styles.banner} accessibilityLiveRegion="assertive">
          <View style={styles.bannerInner}>
            <ActivityIndicator color={color.onDark} />
            <Text variant="smallStrong" tone="onDark">Reconnecting. Your connection dropped; hold on while the call comes back.</Text>
          </View>
        </SafeAreaView>
      ) : null}

      {/* the patient, small, top right */}
      <SafeAreaView edges={["top"]} style={styles.selfWrap} pointerEvents="none">
        <View style={styles.self} accessible accessibilityLabel={camOn ? "Your camera" : "Your camera is off"}>
          {HmsView && localTrackId && camOn ? (
            <HmsView key={localTrackId} trackId={localTrackId} mirror={front} setZOrderMediaOverlay style={styles.selfVideo} scaleType={HMSVideoViewMode.ASPECT_FILL} />
          ) : (
            <View style={[styles.selfVideo, styles.center]}>
              <Text variant="small" tone="onDark">{camOn ? "You" : "Camera off"}</Text>
            </View>
          )}
        </View>
      </SafeAreaView>

      <SafeAreaView edges={["bottom"]} style={styles.controlsWrap}>
        <View style={styles.controls}>
          <Control label={micOn ? "Mute microphone" : "Unmute microphone"} on={micOn} onPress={toggleMic} icon={micOn ? "mic" : "micOff"} disabled={status === "connecting"} />
          <Control label={camOn ? "Turn camera off" : "Turn camera on"} on={camOn} onPress={toggleCam} icon={camOn ? "cam" : "camOff"} disabled={status === "connecting"} />
          <Control label="Flip camera" on onPress={flip} icon="flip" disabled={status === "connecting" || !camOn} />
          <Control label="Leave the call" on onPress={onLeave} icon="leave" danger />
        </View>
      </SafeAreaView>
    </View>
  );
}

function Overlay({ title, body, spinner = false }: { title: string; body: string; spinner?: boolean }) {
  return (
    <View style={styles.overlay} accessibilityLiveRegion="polite">
      {spinner ? <ActivityIndicator color={color.onDark} /> : null}
      <Text variant="cardTitle" tone="onDark" style={styles.centerText}>{title}</Text>
      <Text variant="small" tone="onDark" style={styles.centerText}>{body}</Text>
    </View>
  );
}

const ICONS = {
  mic: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4M9 21h6",
  micOff: "M3 3l18 18M9 9v3a3 3 0 0 0 5.1 2.1M15 9.3V6a3 3 0 0 0-5.7-1.3M6 11a6 6 0 0 0 9.9 4.6M18 11a6 6 0 0 1-.4 2.1M12 17v4M9 21h6",
  cam: "M3 7.5A1.5 1.5 0 0 1 4.5 6h9A1.5 1.5 0 0 1 15 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 3 16.5zM15 10.5l6-3.5v10l-6-3.5",
  camOff: "M3 3l18 18M15 10.5l6-3.5v10l-3.2-1.9M13 6H4.5A1.5 1.5 0 0 0 3 7.5v9A1.5 1.5 0 0 0 4.5 18h9a1.5 1.5 0 0 0 1.4-1",
  flip: "M4 12a8 8 0 0 1 13.7-5.6L20 9M20 4v5h-5M20 12a8 8 0 0 1-13.7 5.6L4 15M4 20v-5h5",
  leave: "M3 14.5c5-4.7 13-4.7 18 0l-2.3 2.6-3.4-1.4v-2.6a10 10 0 0 0-6.6 0v2.6l-3.4 1.4z",
} as const;

function Control({ label, on, onPress, icon, danger = false, disabled = false }: { label: string; on: boolean; onPress: () => void; icon: keyof typeof ICONS; danger?: boolean; disabled?: boolean }) {
  const tint = danger || !on ? color.paper : color.onDark;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.control, !on && styles.controlOff, danger && styles.controlDanger, disabled && styles.controlDisabled, pressed && { opacity: 0.8 }]}
    >
      <Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke={tint} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
        <Path d={ICONS[icon]} fill={icon === "leave" ? tint : "none"} />
      </Svg>
    </Pressable>
  );
}

const CONTROL = 60;

const styles = StyleSheet.create({
  room: { flex: 1, backgroundColor: color.ink },
  full: { ...StyleSheet.absoluteFillObject },
  center: { alignItems: "center", justifyContent: "center" },
  centerText: { textAlign: "center" },
  overlay: { alignItems: "center", gap: space.sm, paddingHorizontal: space.xxl },
  banner: { position: "absolute", top: 0, left: 0, right: 0 },
  bannerInner: { flexDirection: "row", alignItems: "center", gap: space.sm, margin: space.md, padding: space.md, borderRadius: radius.media, backgroundColor: color.ink2 },
  selfWrap: { position: "absolute", top: 0, right: 0 },
  self: { marginTop: space.xxxl + space.xl, marginRight: space.lg, width: 104, height: 148, borderRadius: radius.media, overflow: "hidden", backgroundColor: color.ink2 },
  selfVideo: { width: 104, height: 148 },
  controlsWrap: { position: "absolute", left: 0, right: 0, bottom: 0 },
  controls: { flexDirection: "row", justifyContent: "center", gap: space.lg, paddingVertical: space.lg },
  control: { width: CONTROL, height: CONTROL, minWidth: TAP, minHeight: TAP, borderRadius: CONTROL / 2, alignItems: "center", justifyContent: "center", backgroundColor: color.ink2 },
  controlOff: { backgroundColor: color.ink3 },
  controlDanger: { backgroundColor: color.high },
  controlDisabled: { opacity: 0.5 },
});
