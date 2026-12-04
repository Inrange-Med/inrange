"use client";

/*
  Add a doctor, or edit one (`doctor` set; the mobile is then read-only, since it is their sign-in). It asks what
  the client's doctor onboarding form collects (3 Dec 2026 call), in four short groups so it never reads as a wall:
  who they are, their registration, their clinic, and what patients see. Email, home address and signature are the
  team's only, and the form says so beside each. The photo and the signature are uploaded here (the photo is a public
  link because it is drawn on cards sent to patients; the signature stays private and opens only for admin).
  The checks mirror the backend's: a 10-digit Indian mobile, a name, a specialisation and a registration number, a
  fee in whole rupees, a 6-digit pincode, a usable email and photo link; lengths are capped where the backend trims.
  A refusal from the backend (the number already belongs to someone) shows under the form as it is.
*/

import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { ArrowRight, UploadSimple } from "@phosphor-icons/react";
import ErrorNotice from "@/components/ui/ErrorNotice";
import FileOpenButton from "@/components/ui/FileOpenButton";
import { useToast } from "@/components/ui/ToastProvider";
import formStyles from "@/components/ui/styles/FormControls.module.css";
import { isValidMobile, mobileDigitsFrom } from "@/lib/format/phone";
import { errorMessage } from "@/lib/http/apiClient";
import {
  addDoctor,
  getDoctorSignature,
  updateDoctor,
  uploadStaffPicture,
} from "@/services/adminService";
import type { AdminDoctor, DoctorDetails } from "@/types/admin";
import PhotoField, { isPhotoLink } from "@/app/admin/components/PhotoField";
import adminStyles from "@/components/ui/styles/StaffSurfaces.module.css";
import s from "@/components/ui/styles/StaffPanels.module.css";

type Values = Omit<
  DoctorDetails,
  "languages" | "consultationFeeRupees" | "photoUrl"
> & { mobile: string; languages: string; fee: string };

type Field = keyof Values;

type FieldSpec = {
  name: Field;
  label: string;
  max: number;
  hint?: string;
  placeholder?: string;
  wide?: boolean;
  long?: boolean;
  numeric?: boolean;
};

const TEAM_ONLY = "For the team. Never shown to patients.";

/** The form in the order the client's onboarding form asks it, grouped. The photo and signature sit in their group. */
const GROUPS: { key: string; title: string; fields: FieldSpec[] }[] = [
  {
    key: "who",
    title: "Who they are",
    fields: [
      {
        name: "fullName",
        label: "Full name",
        max: 120,
        placeholder: "Dr. Asha Rao",
      },
      {
        name: "mobile",
        label: "Mobile",
        max: 16,
        hint: "The doctor signs in with this.",
        numeric: true,
      },
      { name: "email", label: "Email", max: 120, hint: TEAM_ONLY },
      {
        name: "languages",
        label: "Languages",
        max: 200,
        hint: "Separate with commas.",
      },
      {
        name: "homeAddress",
        label: "Home address",
        max: 300,
        hint: TEAM_ONLY,
        wide: true,
      },
    ],
  },
  {
    key: "registration",
    title: "Registration",
    fields: [
      {
        name: "council",
        label: "Medical council",
        max: 120,
        placeholder: "Delhi Medical Council",
      },
      { name: "registrationNo", label: "Registration number", max: 60 },
      {
        name: "qualification",
        label: "Qualification",
        max: 200,
        placeholder: "MBBS, MD (Medicine)",
      },
      { name: "specialization", label: "Specialisation", max: 120 },
    ],
  },
  {
    key: "clinic",
    title: "Clinic",
    fields: [
      { name: "clinicName", label: "Clinic name", max: 120 },
      { name: "clinicPincode", label: "Clinic pincode", max: 6, numeric: true },
      { name: "clinicAddress", label: "Clinic address", max: 300, wide: true },
    ],
  },
  {
    key: "shown",
    title: "Shown to patients",
    fields: [
      {
        name: "experience",
        label: "Years of experience",
        max: 60,
        placeholder: "12 years",
      },
      {
        name: "patientsTreated",
        label: "Patients treated",
        max: 40,
        placeholder: "1,000+",
      },
      {
        name: "fee",
        label: "Fee in rupees",
        max: 7,
        hint: "Leave empty for no fee.",
        numeric: true,
      },
      { name: "about", label: "Short bio", max: 1000, wide: true, long: true },
      {
        name: "socials",
        label: "Social media links",
        max: 500,
        hint: "Separate with commas.",
        wide: true,
      },
    ],
  },
];

const ORDER = GROUPS.flatMap((group) =>
  group.fields.map((field) => field.name),
);

const valuesFor = (doctor: AdminDoctor | null): Values => ({
  mobile: doctor?.mobile ?? "",
  fullName: doctor?.fullName ?? "",
  email: doctor?.email ?? "",
  homeAddress: doctor?.homeAddress ?? "",
  languages: doctor ? doctor.languages.join(", ") : "English, Hindi",
  council: doctor?.council ?? "",
  registrationNo: doctor?.registrationNo ?? "",
  qualification: doctor?.qualification ?? "",
  specialization: doctor?.specialization ?? "",
  clinicName: doctor?.clinicName ?? "",
  clinicAddress: doctor?.clinicAddress ?? "",
  clinicPincode: doctor?.clinicPincode ?? "",
  experience: doctor?.experience ?? "",
  patientsTreated: doctor?.patientsTreated ?? "",
  fee: doctor?.consultationFeeRupees?.toString() ?? "",
  about: doctor?.about ?? "",
  socials: doctor?.socials ?? "",
});

type Problems = Partial<Record<Field | "photoUrl", string>>;

function problemsIn(values: Values, photoUrl: string, creating: boolean) {
  const problems: Problems = {};
  if (!values.fullName.trim()) problems.fullName = "Add the full name.";
  if (creating && !isValidMobile(mobileDigitsFrom(values.mobile)))
    problems.mobile = "Enter a 10-digit mobile number starting with 6 to 9.";
  if (
    values.email.trim() &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(values.email.trim())
  )
    problems.email = "That email does not look right.";
  if (values.languages.split(",").filter((l) => l.trim()).length > 8)
    problems.languages = "List up to 8 languages.";
  if (!values.registrationNo.trim())
    problems.registrationNo = "Add the registration number.";
  if (!values.specialization.trim())
    problems.specialization = "Add the specialisation.";
  if (
    values.clinicPincode.trim() &&
    !/^[1-9]\d{5}$/.test(values.clinicPincode.trim())
  )
    problems.clinicPincode = "A pincode is 6 digits.";
  if (values.fee.trim() && !/^\d+$/.test(values.fee.trim()))
    problems.fee = "Use whole rupees, numbers only.";
  if (!isPhotoLink(photoUrl))
    problems.photoUrl = "Use a link starting with https://, or upload a photo.";
  return problems;
}

const detailsFrom = (values: Values, photoUrl: string): DoctorDetails => ({
  fullName: values.fullName.trim(),
  specialization: values.specialization.trim(),
  qualification: values.qualification.trim(),
  registrationNo: values.registrationNo.trim(),
  council: values.council.trim(),
  experience: values.experience.trim(),
  languages: values.languages
    .split(",")
    .map((language) => language.trim())
    .filter(Boolean),
  about: values.about.trim(),
  consultationFeeRupees: values.fee.trim() ? Number(values.fee.trim()) : null,
  email: values.email.trim(),
  homeAddress: values.homeAddress.trim(),
  clinicName: values.clinicName.trim(),
  clinicAddress: values.clinicAddress.trim(),
  clinicPincode: values.clinicPincode.trim(),
  photoUrl: photoUrl.trim(),
  socials: values.socials.trim(),
  patientsTreated: values.patientsTreated.trim(),
});

export default function DoctorForm({
  doctor,
  onSaved,
  onCancel,
}: {
  doctor: AdminDoctor | null;
  onSaved: (doctor: AdminDoctor, created: boolean) => void;
  onCancel: () => void;
}) {
  const toast = useToast();
  const creating = doctor === null;
  const [values, setValues] = useState(() => valuesFor(doctor));
  const [photoUrl, setPhotoUrl] = useState(doctor?.photoUrl ?? "");
  // a new signature's private path, sent with the save; the one on file stays until then
  const [signature, setSignature] = useState<string | null>(null);
  const [signing, setSigning] = useState(false);
  const signatureFile = useRef<HTMLInputElement>(null);
  const [problems, setProblems] = useState<Problems>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idFor = (name: string) => `doctor-${doctor?.id ?? "new"}-${name}`;

  const uploadSignature = async (file: File | undefined) => {
    if (!file || signing) return;
    setSigning(true);
    setError(null);
    try {
      setSignature(await uploadStaffPicture(file, "signature"));
    } catch (caught) {
      setError(
        errorMessage(caught, "The signature did not upload. Try again."),
      );
    } finally {
      setSigning(false);
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found = problemsIn(values, photoUrl, creating);
    setProblems(found);
    const first = [...ORDER, "photoUrl"].find((name) => name in found);
    if (first) {
      document.getElementById(idFor(first))?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const details = {
        ...detailsFrom(values, photoUrl),
        ...(signature && { signatureUrl: signature }),
      };
      const saved = creating
        ? await addDoctor({
            mobile: mobileDigitsFrom(values.mobile),
            ...details,
          })
        : await updateDoctor(doctor.id, details);
      toast(
        creating ? `${saved.fullName} added. Now set their hours.` : "Saved",
      );
      onSaved(saved, creating);
    } catch (caught) {
      setError(errorMessage(caught));
      setBusy(false);
    }
  };

  const input = (field: FieldSpec) => {
    const id = idFor(field.name);
    const problem = problems[field.name];
    const readOnly = field.name === "mobile" && !creating;
    const common = {
      id,
      value: values[field.name],
      maxLength: field.max,
      placeholder: field.placeholder,
      readOnly,
      "aria-invalid": Boolean(problem),
      "aria-describedby":
        problem || field.hint || readOnly ? `${id}-note` : undefined,
      onChange: (
        event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
      ) => {
        setValues({ ...values, [field.name]: event.target.value });
        if (problem) setProblems({ ...problems, [field.name]: undefined });
      },
    };
    return (
      <div
        key={field.name}
        className={`${formStyles.field} ${field.wide ? adminStyles.wide : ""}`}
      >
        <label className={formStyles.label} htmlFor={id}>
          {field.label}
        </label>
        {field.long ? (
          <textarea {...common} className={adminStyles.textarea} rows={4} />
        ) : (
          <input
            {...common}
            className={`${formStyles.input} ${adminStyles.input}`}
            type={
              field.name === "mobile"
                ? "tel"
                : field.name === "email"
                  ? "email"
                  : "text"
            }
            inputMode={field.numeric ? "numeric" : undefined}
            autoComplete="off"
          />
        )}
        {(problem || readOnly || field.hint) && (
          <p
            id={`${id}-note`}
            className={problem ? formStyles.err : formStyles.hint}
          >
            {problem ?? (readOnly ? "Cannot be changed." : field.hint)}
          </p>
        )}
      </div>
    );
  };

  const signatureField = (
    <div className={formStyles.field}>
      <span className={formStyles.label}>Signature</span>
      <div className={adminStyles.actions}>
        <button
          type="button"
          className={adminStyles.textBtn}
          disabled={signing}
          onClick={() => signatureFile.current?.click()}
        >
          <UploadSimple size={16} aria-hidden="true" />
          {signing
            ? "Uploading"
            : signature || doctor?.hasSignature
              ? "Upload a new signature"
              : "Upload the signature"}
        </button>
        {!signature && doctor?.hasSignature && (
          <FileOpenButton
            className={adminStyles.textBtn}
            load={() => getDoctorSignature(doctor.id)}
          >
            {(opening) => (opening ? "Opening" : "See the one on file")}
          </FileOpenButton>
        )}
      </div>
      <input
        ref={signatureFile}
        type="file"
        accept="image/jpeg,image/png"
        hidden
        onChange={(event) => {
          void uploadSignature(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
      <p className={formStyles.hint}>
        {signature ? "Uploaded. Save to keep it. " : ""}
        {TEAM_ONLY}
      </p>
    </div>
  );

  return (
    <form className={adminStyles.form} onSubmit={submit} noValidate>
      {GROUPS.map((group) => (
        <section
          key={group.key}
          className={adminStyles.form}
          aria-labelledby={idFor(group.key)}
        >
          <h3 id={idFor(group.key)} className={s.sectionHead}>
            {group.title}
          </h3>
          <div className={adminStyles.fields}>
            {group.key === "shown" && (
              <PhotoField
                id={idFor("photoUrl")}
                name={values.fullName}
                value={photoUrl}
                problem={problems.photoUrl}
                inputClassName={`${formStyles.input} ${adminStyles.input}`}
                onChange={(link) => {
                  setPhotoUrl(link);
                  setProblems({ ...problems, photoUrl: undefined });
                }}
              />
            )}
            {group.fields.map(input)}
            {group.key === "registration" && signatureField}
          </div>
        </section>
      ))}

      {error && <ErrorNotice message={error} />}

      <div className={adminStyles.actions}>
        <button type="submit" className="btn" data-busy={busy} disabled={busy}>
          <span>{busy ? "Saving" : creating ? "Add doctor" : "Save"}</span>
          <span className="well" aria-hidden="true">
            {busy ? (
              <span className={formStyles.spin} />
            ) : (
              <ArrowRight size={18} />
            )}
          </span>
        </button>
        <button
          type="button"
          className="btn btn--ghost"
          disabled={busy}
          data-busy={false}
          onClick={onCancel}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
