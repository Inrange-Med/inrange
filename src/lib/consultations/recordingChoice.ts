/**
 * The patient's recording choice for one call, kept on this device (localStorage), so a box they unticked stays
 * unticked when they rejoin the same call (5 Dec 2026: the box otherwise arrives ticked).
 */

const keyFor = (appointmentId: string) => `inrange-record-${appointmentId}`;

/** true or false once they chose for this call; null when they have not (or storage is blocked). */
export function readRecordingChoice(appointmentId: string): boolean | null {
  try {
    const kept = localStorage.getItem(keyFor(appointmentId));
    return kept === null ? null : kept === "1";
  } catch {
    return null;
  }
}

export function saveRecordingChoice(appointmentId: string, yes: boolean) {
  try {
    localStorage.setItem(keyFor(appointmentId), yes ? "1" : "0");
  } catch {
    // storage blocked: the choice still holds until the page closes
  }
}
