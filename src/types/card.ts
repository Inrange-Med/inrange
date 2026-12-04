/**
 * A person's card: the image above a WhatsApp message (the doctor on "consultation booked", the counsellor on
 * their introduction), drawn by src/app/card. Every field but the name may be empty, and an empty one is left out.
 */
export type PersonCard = {
  kind: "doctor" | "counsellor";
  name: string;
  /** an absolute https URL, or a path on this site ("/img/...") */
  photoUrl: string | null;
  /** the line under the role: a counsellor's title, a doctor's qualification */
  line: string | null;
  /** "7+" over "years of experience" */
  experience: string | null;
  /** "1,000+" over "patients served" (counsellor) or "patients treated" (doctor) */
  patients: string | null;
  about: string | null;
  /** a counsellor's "helps with" tags */
  helpsWith: string[];
  /** a doctor's registration: "2022/06/2939, Maharashtra Medical Council" */
  registration: string | null;
  languages: string[];
};
