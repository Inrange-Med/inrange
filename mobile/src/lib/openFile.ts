/**
 * Opens a stored file (prescription PDF, lab report, uploaded report) the native way: it is downloaded
 * through the signed-in API into the app's private cache (apiDownload), handed to the system viewer
 * (iOS Quick Look and share sheet; on Android the phone's PDF or image viewer, else the share sheet), and deleted from the cache once
 * the viewer closes, so no health record stays on the phone. The web does the same with a Blob in a tab.
 */

import { File, Paths } from "expo-file-system";
import * as IntentLauncher from "expo-intent-launcher";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";
import { apiDownload } from "@/lib/http/apiClient";

const KINDS = {
  pdf: { ext: "pdf", mimeType: "application/pdf", UTI: "com.adobe.pdf" },
  jpg: { ext: "jpg", mimeType: "image/jpeg", UTI: "public.jpeg" },
  png: { ext: "png", mimeType: "image/png", UTI: "public.png" },
} as const;
type Kind = keyof typeof KINDS;

/** What the first bytes say the file is: a PDF, a JPEG or a PNG (an uploaded report may be a photo). */
function sniff(file: File): Kind {
  try {
    const handle = file.open();
    const head = handle.readBytes(4);
    handle.close();
    if (head[0] === 0xff && head[1] === 0xd8) return "jpg";
    if (head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) return "png";
  } catch {
    // unreadable here: the viewer gets it as a PDF, the usual case
  }
  return "pdf";
}

/**
 * `path` comes from the record that owns the file (`prescription.pdf`, `booking.reportFile`,
 * `report.file`); `name` is the file name the patient sees if they save or share it, without extension.
 * `title` heads the Android chooser. Throws an Error with a sentence to show.
 */
export async function openStoredFile(path: string, name: string, title: string) {
  if (!path.startsWith("/api/files/")) throw new Error("This file is not available.");
  if (!(await Sharing.isAvailableAsync()))
    throw new Error("This phone cannot open files from inrange. Update the phone's software and try again.");
  const uri = await apiDownload(path, `${name}.download`);
  let file = new File(uri);
  const kind = KINDS[sniff(file)];
  const finalName = `${name}.${kind.ext}`.replace(/[^\w.-]+/g, "_");
  const target = new File(Paths.cache, finalName);
  try {
    if (target.exists) target.delete();
    file.rename(finalName);
    file = new File(Paths.cache, finalName);
    if (Platform.OS === "android") {
      // Android: open it in the phone's own viewer (the share sheet alone offers no way to read it);
      // a phone with no PDF or image viewer still gets the share sheet
      try {
        await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
          data: file.contentUri,
          type: kind.mimeType,
          flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
        });
        return;
      } catch {
        // no viewer installed: fall through to share
      }
    }
    await Sharing.shareAsync(file.uri, { mimeType: kind.mimeType, UTI: kind.UTI, dialogTitle: title });
  } finally {
    try {
      if (file.exists) file.delete();
    } catch {
      // a file the viewer still holds is replaced on the next open
    }
  }
}
