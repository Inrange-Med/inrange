/**
 * Upload a lab report: choose the file, then send it (the web's LabReportUpload,
 * src/components/ui/LabReportUpload.tsx, same words and limits). Three ways in on a phone: a PDF from
 * Files, a photo from the library, or the camera. The server accepts only PDF, PNG or JPEG (it sniffs the
 * bytes) and the iPhone camera gives HEIC, so every image is turned into a JPEG on the phone first
 * (expo-image-manipulator), shrunk if it is very large so a clear photo stays under 10 MB. Nothing is
 * kept: the picked file lives in the app's cache only until the upload.
 */

import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { Linking, View } from "react-native";
import { errorMessage } from "@/lib/http/apiClient";
import type { NewReport } from "@/types/report";
import { Button, Card, Notice, Text, space } from "@m/kit";

const MAX_BYTES = 10 * 1024 * 1024;
/** A report photo this long on its longest side still reads clearly, and stays well under 10 MB as a JPEG. */
const MAX_EDGE = 3000;

/** "820.4 KB", "2.1 MB" */
const fileSize = (bytes: number) => (bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`);

type Picked = { uri: string; name: string; type: "application/pdf" | "image/jpeg"; size: number };

const sizeOf = (uri: string, known?: number | null) => {
  if (known && known > 0) return known;
  try {
    return new File(uri).size ?? 0;
  } catch {
    return 0;
  }
};

/** Any image (HEIC, PNG, a huge camera photo) as a JPEG the server takes, under 10 MB. */
async function asJpeg(uri: string, name: string): Promise<Picked> {
  const first = await ImageManipulator.manipulate(uri).renderAsync();
  const longest = Math.max(first.width, first.height);
  const image = longest > MAX_EDGE ? await ImageManipulator.manipulate(first).resize(first.width >= first.height ? { width: MAX_EDGE } : { height: MAX_EDGE }).renderAsync() : first;
  let saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.85 });
  let size = sizeOf(saved.uri);
  if (size > MAX_BYTES) {
    saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.6 });
    size = sizeOf(saved.uri);
  }
  return { uri: saved.uri, name: `${name.replace(/\.[^.]+$/, "") || "Lab report"}.jpg`, type: "image/jpeg", size };
}

export function ReportUploadForm({
  chooseLabel,
  submitLabel,
  onUpload,
}: {
  chooseLabel: string;
  submitLabel: string;
  onUpload: (report: NewReport) => Promise<void>;
}) {
  const [file, setFile] = useState<Picked | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cameraOff, setCameraOff] = useState(false);

  const take = (picked: Picked) => {
    const problem = picked.size > MAX_BYTES ? (picked.type === "application/pdf" ? "This file is over 10 MB. Choose a smaller one." : "This photo is over 10 MB even after shrinking. Take it again a little further from the report.") : null;
    setError(problem);
    setFile(problem ? null : picked);
  };

  const prepare = async (work: () => Promise<Picked | null>) => {
    if (preparing || busy) return;
    setPreparing(true);
    setError(null);
    setCameraOff(false);
    try {
      const picked = await work();
      if (picked) take(picked);
    } catch {
      setError("That file could not be read. Choose it again, or take a photo of the report instead.");
    } finally {
      setPreparing(false);
    }
  };

  const fromFiles = () =>
    prepare(async () => {
      const result = await DocumentPicker.getDocumentAsync({ type: ["application/pdf", "image/*"], copyToCacheDirectory: true, multiple: false });
      const asset = result.canceled ? null : result.assets[0];
      if (!asset) return null;
      const mime = (asset.mimeType ?? "").toLowerCase();
      const isPdf = mime === "application/pdf" || /\.pdf$/i.test(asset.name);
      if (isPdf) return { uri: asset.uri, name: asset.name, type: "application/pdf", size: sizeOf(asset.uri, asset.size) };
      if (mime.startsWith("image/") || /\.(heic|heif|png|jpe?g|webp)$/i.test(asset.name)) return asJpeg(asset.uri, asset.name);
      setError("Choose a PDF, PNG or JPEG file.");
      return null;
    });

  const fromPhotos = () =>
    prepare(async () => {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: false, quality: 1 });
      const asset = result.canceled ? null : result.assets[0];
      return asset ? asJpeg(asset.uri, asset.fileName ?? "Lab report") : null;
    });

  const fromCamera = () =>
    prepare(async () => {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        setCameraOff(true);
        return null;
      }
      const result = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 1 });
      const asset = result.canceled ? null : result.assets[0];
      return asset ? asJpeg(asset.uri, "Lab report") : null;
    });

  const submit = async () => {
    if (!file || busy) return;
    setBusy(true);
    setError(null);
    try {
      // React Native's FormData sends a file given as { uri, name, type }
      const part = { uri: file.uri, name: file.name, type: file.type } as unknown as globalThis.File;
      await onUpload({ file: part, title: file.name.replace(/\.[^.]+$/, "") });
    } catch (caught) {
      setError(errorMessage(caught, "The report could not be sent. Check your connection and try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: space.md }}>
      <Card>
        <Text variant="cardTitle">{file ? file.name : chooseLabel}</Text>
        <Text variant="small" tone="ink3">
          {preparing
            ? "Getting the file ready"
            : file
              ? `${fileSize(file.size)}. Choose again to change it.`
              : "A PDF or a clear photo of the full report, from the last 3 months. Up to 10 MB."}
        </Text>
        <Button kind="ghost" label="Choose a PDF from Files" disabled={preparing || busy} onPress={fromFiles} />
        <Button kind="ghost" label="Choose a photo" disabled={preparing || busy} onPress={fromPhotos} />
        <Button kind="ghost" label="Take a photo of the report" disabled={preparing || busy} onPress={fromCamera} />
      </Card>
      {cameraOff ? (
        <Notice
          tone="error"
          title="The camera is off for inrange."
          body="Turn it on in Settings, or choose a PDF or photo instead."
          action="Open Settings"
          onAction={() => Linking.openSettings().catch(() => {})}
        />
      ) : null}
      {error ? <Notice tone="error" title={error} /> : null}
      <Button label={busy ? "Uploading" : submitLabel} busy={busy || preparing} disabled={!file} onPress={submit} testID="report-send" />
    </View>
  );
}
