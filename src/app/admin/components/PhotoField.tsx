"use client";

/*
  A staff photo for the cards sent to patients (3 Dec 2026 call): a doctor's on the doctor form, a salesperson's on
  the sales team sheet. "Upload a photo" puts a JPEG or PNG in the public photo store and fills in its link; the link
  can also be typed (an https link, or a site path starting with "/" for a portrait already on the site). The
  preview is the same round portrait the staff screens use.
*/

import { useRef, useState } from "react";
import { UploadSimple } from "@phosphor-icons/react";
import Avatar from "@/components/ui/Avatar";
import formStyles from "@/components/ui/styles/FormControls.module.css";
import adminStyles from "@/components/ui/styles/StaffSurfaces.module.css";
import { errorMessage } from "@/lib/http/apiClient";
import { uploadStaffPicture } from "@/services/adminService";

/** The check the backend makes: an https link, or a site path. "" is no photo. */
export const isPhotoLink = (value: string) =>
  !value.trim() ||
  /^https:\/\/\S+$/.test(value.trim()) ||
  /^\/[^/\s]\S*$/.test(value.trim());

export default function PhotoField({
  id,
  name,
  value,
  onChange,
  problem,
  inputClassName,
}: {
  id: string;
  /** whose photo, for the initials while there is none */
  name: string;
  value: string;
  onChange: (link: string) => void;
  /** the form's own check, shown under the field */
  problem?: string;
  inputClassName: string;
}) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const note = problem ?? error;

  const upload = async (picked: File | undefined) => {
    if (!picked || busy) return;
    setBusy(true);
    setError(null);
    try {
      onChange(await uploadStaffPicture(picked, "photo"));
    } catch (caught) {
      setError(errorMessage(caught, "The photo did not upload. Try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`${formStyles.field} ${adminStyles.wide}`}>
      <label className={formStyles.label} htmlFor={id}>
        Photo
      </label>
      <div className={adminStyles.actions}>
        <Avatar
          name={name || "Photo"}
          src={isPhotoLink(value) && value.trim() ? value.trim() : null}
          size={48}
        />
        <button
          type="button"
          className={adminStyles.textBtn}
          disabled={busy}
          onClick={() => file.current?.click()}
        >
          <UploadSimple size={16} aria-hidden="true" />
          {busy
            ? "Uploading"
            : value
              ? "Upload another photo"
              : "Upload a photo"}
        </button>
      </div>
      <input
        ref={file}
        type="file"
        accept="image/jpeg,image/png"
        hidden
        onChange={(event) => {
          void upload(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
      <input
        id={id}
        className={inputClassName}
        value={value}
        maxLength={500}
        placeholder="Or paste a link: https://..."
        autoComplete="off"
        aria-invalid={Boolean(note)}
        aria-describedby={`${id}-note`}
        onChange={(event) => {
          onChange(event.target.value);
          setError(null);
        }}
      />
      <p id={`${id}-note`} className={note ? formStyles.err : formStyles.hint}>
        {note ?? "A JPEG or PNG. It goes on the cards sent to patients."}
      </p>
    </div>
  );
}
