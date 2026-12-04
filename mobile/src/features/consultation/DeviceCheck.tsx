/**
 * The camera and microphone check before a video call (the web's src/components/ui/DeviceCheck.tsx, same
 * words where they hold). It asks for the camera AND the microphone up front on both platforms
 * (expo-camera's permission hooks) and shows a live front-camera self-view (CameraView: front, muted,
 * nothing recorded or sent). A refusal names where to allow both, with a button that opens Settings.
 * The caller reads the result through onChange (the pre-join screen gates Join on it) and turns the
 * preview off with `preview={false}` before 100ms takes the camera, so the two never fight for it.
 */

import { Camera, CameraView, useCameraPermissions, useMicrophonePermissions } from "expo-camera";
import { useEffect, useState } from "react";
import { Linking, Platform, StyleSheet, View } from "react-native";
import { Button, Notice, Text, color, radius, space } from "@m/kit";

export type PermissionState = "unknown" | "asking" | "granted" | "denied" | "blocked";

type Response = { granted: boolean; canAskAgain: boolean } | null;
const combine = (camera: Response, mic: Response): PermissionState => {
  if (!camera || !mic) return "unknown";
  if (camera.granted && mic.granted) return "granted";
  if ((!camera.granted && !camera.canAskAgain) || (!mic.granted && !mic.canAskAgain)) return "blocked";
  return "unknown";
};

/** Asks for the camera, then the microphone (both platforms). */
export async function requestCallPermissions(): Promise<Exclude<PermissionState, "unknown" | "asking">> {
  const camera = await Camera.requestCameraPermissionsAsync();
  const mic = await Camera.requestMicrophonePermissionsAsync();
  if (camera.granted && mic.granted) return "granted";
  return (!camera.granted && !camera.canAskAgain) || (!mic.granted && !mic.canAskAgain) ? "blocked" : "denied";
}

export const BLOCKED_TEXT =
  Platform.OS === "ios"
    ? "Open Settings, then inrange, and turn on Camera and Microphone. Come back and try again."
    : "Open Settings, then Permissions, and allow Camera and Microphone for inrange. Come back and try again.";

/** The recovery words when the phone refuses: what is blocked, where to allow it, and the way back. */
export function PermissionHelp({ onRetry }: { onRetry: () => void }) {
  return (
    <View style={styles.wrap}>
      <Notice tone="error" title="inrange cannot use the camera or microphone" body={BLOCKED_TEXT} />
      <Button kind="ghost" label="Open Settings" onPress={() => Linking.openSettings().catch(() => {})} />
      <Button kind="quiet" label="Try again" onPress={onRetry} />
    </View>
  );
}

/**
 * `quiet` makes "Start the check" a ghost pill, for a screen whose one main action comes after it (Join).
 * `preview={false}` releases the camera (the self-view unmounts) while the permission result stays.
 */
export function DeviceCheck({
  seenBy = "your doctor",
  quiet = true,
  preview = true,
  onChange,
}: {
  seenBy?: string;
  quiet?: boolean;
  preview?: boolean;
  onChange?: (state: PermissionState) => void;
}) {
  const [camera, requestCamera] = useCameraPermissions();
  const [mic, requestMic] = useMicrophonePermissions();
  const [asking, setAsking] = useState(false);
  const [refused, setRefused] = useState(false);
  const [cameraError, setCameraError] = useState(false);
  // "Camera works" only once the camera has really started (onCameraReady), never before or after a failure
  const [cameraReady, setCameraReady] = useState(false);

  const known = combine(camera, mic);
  const state: PermissionState = asking ? "asking" : known === "unknown" && refused ? "denied" : known;

  useEffect(() => {
    onChange?.(state);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const start = async () => {
    setAsking(true);
    setCameraError(false);
    try {
      const c = camera?.granted ? camera : await requestCamera();
      const m = mic?.granted ? mic : await requestMic();
      setRefused(!(c.granted && m.granted));
    } catch {
      setRefused(true);
    } finally {
      setAsking(false);
    }
  };

  if (state === "granted") {
    return (
      <View style={styles.wrap} accessibilityLiveRegion="polite">
        <View style={styles.stage}>
          {preview && !cameraError ? (
            <CameraView
              style={styles.video}
              facing="front"
              mute
              accessibilityLabel={`Your camera. This is what ${seenBy} will see.`}
              onMountError={() => {
                setCameraReady(false);
                setCameraError(true);
              }}
              onCameraReady={() => setCameraReady(true)}
            />
          ) : (
            <View style={[styles.video, styles.center]}>
              <Text variant="small" tone="onDark" style={styles.centerText}>
                {cameraError ? "The camera could not start. Close any other app using it, such as another call, then try again." : "Camera ready."}
              </Text>
            </View>
          )}
        </View>
        {cameraError ? <Button kind="ghost" label="Try again" onPress={() => setCameraError(false)} /> : null}
        {cameraReady && !cameraError ? (
          <Text variant="bodyStrong" tone="green">{`Camera works. This is what ${seenBy} will see.`}</Text>
        ) : cameraError ? (
          <Text variant="bodyStrong">{`You can still join: ${seenBy} will hear you, and your camera may start once the call does.`}</Text>
        ) : (
          <Text variant="small" tone="ink3">Starting the camera.</Text>
        )}
        <Text variant="small">Microphone allowed. Nothing is recorded, and both turn off when you join or close this.</Text>
        <Text variant="small" tone="ink3">Sit facing a window or a lamp, with your phone at eye level. Earphones help in a busy house.</Text>
      </View>
    );
  }
  if (state === "blocked") return <PermissionHelp onRetry={start} />;
  return (
    <View style={styles.wrap}>
      {state === "denied" ? (
        <Notice tone="error" title="The camera or microphone was not allowed" body="Your doctor needs both to see and hear you. Tap Try again and choose Allow." />
      ) : (
        <Text variant="small">Your phone will ask to use the camera and microphone. Nothing is recorded, and both turn off when you close this.</Text>
      )}
      <Button
        kind={quiet ? "ghost" : "main"}
        busy={state === "asking"}
        label={state === "denied" ? "Try again" : state === "asking" ? "Waiting for your phone" : "Start the check"}
        onPress={start}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.md },
  stage: { borderRadius: radius.media, overflow: "hidden", backgroundColor: color.ink },
  video: { width: "100%", aspectRatio: 3 / 4, maxHeight: 360 },
  center: { alignItems: "center", justifyContent: "center", padding: space.xl },
  centerText: { textAlign: "center" },
});
