/**
 * The people on the cards above WhatsApp messages (src/app/card). Public: no sign-in, because Meta fetches the
 * card. Doc: docs/backend/whatsapp.md
 *   GET /api/cards/doctor/:id       an active doctor's card fields, else 404
 *   GET /api/cards/counsellor/:id   an active salesperson's card fields ("counsellor" to patients), else 404
 */

import { ApiError, apiRequest } from "@/lib/http/apiClient";
import type { PersonCard } from "@/types/card";

type RawCard = Partial<{
  name: string;
  photoUrl: string;
  qualification: string;
  title: string;
  experience: string;
  patientsTreated: string;
  patientsServed: string;
  about: string;
  helpsWith: string[];
  registrationNo: string;
  council: string;
  languages: string[];
}>;

const text = (value: unknown) =>
  typeof value === "string" && value.trim() ? value.trim() : null;
const list = (value: unknown) =>
  Array.isArray(value) ? value.map(text).filter((v): v is string => !!v) : [];

function toCard(kind: PersonCard["kind"], r: RawCard): PersonCard {
  const registration = [text(r.registrationNo), text(r.council)]
    .filter(Boolean)
    .join(", ");
  return {
    kind,
    name: text(r.name) ?? "",
    photoUrl: text(r.photoUrl),
    line: text(kind === "doctor" ? r.qualification : r.title),
    // "12 years" sits over "years of experience": the number alone
    experience:
      text(r.experience)?.replace(/\s*(years?|yrs?)\.?$/i, "") || null,
    patients: text(kind === "doctor" ? r.patientsTreated : r.patientsServed),
    about: text(r.about),
    helpsWith: kind === "counsellor" ? list(r.helpsWith) : [],
    registration: kind === "doctor" && registration ? registration : null,
    languages: kind === "doctor" ? list(r.languages) : [],
  };
}

/** null when there is no such active person (the card answers 404). */
export async function getPersonCard(
  kind: PersonCard["kind"],
  id: string,
): Promise<PersonCard | null> {
  try {
    const body = await apiRequest<{ data?: RawCard }>(
      `/api/cards/${kind}/${encodeURIComponent(id)}`,
      { authenticated: false },
    );
    return body.data?.name ? toCard(kind, body.data) : null;
  } catch (caught) {
    if (caught instanceof ApiError && caught.status === 404) return null;
    throw caught;
  }
}
