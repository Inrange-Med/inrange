"use client";

/**
 * The consultation room for both roles. Before joining: a camera and microphone check (and, for the
 * patient, one box: may this call be recorded, ticked unless they said no to recording), then Join now,
 * which asks the backend for the 100ms room (GET /api/video/appointments/:id/join) and embeds it
 * full screen. The doctor's call opens in its own tab (doctor portal v2), so for the doctor Leave and End
 * both end on "Finish the prescription in your other tab" with Close this tab; the patient's Leave goes
 * back to Home. A doctor can end the consultation for everyone (POST /api/video/appointments/:id/end),
 * confirmed in a sheet. Signed out, it sends the person to sign in and back here; a failed join and the
 * ended call each offer a way out.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PhoneDisconnect, SignOut } from "@phosphor-icons/react";
import {
  endVideoConsultation,
  joinVideoConsultation,
} from "@/services/videoConsultationService";
import type { VideoRoom } from "@/types/appointment";
import { errorMessage } from "@/lib/http/apiClient";
import { useApiResource } from "@/hooks/useApiResource";
import { useSessionUser } from "@/hooks/useSessionUser";
import { getMyProfile } from "@/services/patientProfileService";
import {
  readRecordingChoice,
  saveRecordingChoice,
} from "@/lib/consultations/recordingChoice";
import { signInHrefFor } from "@/lib/navigation/signInReturn";
import { homePathFor } from "@/lib/session/authSession";
import Wordmark from "@/components/ui/Wordmark";
import ErrorNotice from "@/components/ui/ErrorNotice";
import LoadingSkeleton from "@/components/ui/LoadingSkeleton";
import PreJoin from "./PreJoin";
import EndConsultationSheet from "./EndConsultationSheet";
import CallEnded from "./CallEnded";
import styles from "./ConsultationRoom.module.css";

type Stage =
  | { name: "before" }
  | { name: "live"; room: VideoRoom }
  | { name: "ended"; left?: boolean };

export default function ConsultationRoom({
  appointmentId,
}: {
  appointmentId: string;
}) {
  const router = useRouter();
  const { status } = useSessionUser();
  const isDoctor = status === "DOCTOR";
  const signedOut = status === "OUT";
  const signInHref = signInHrefFor(`/consultation/${appointmentId}`);
  const [stage, setStage] = useState<Stage>({ name: "before" });
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [confirmingEnd, setConfirmingEnd] = useState(false);
  const [loadedLink, setLoadedLink] = useState<string | null>(null);
  // The patient's yes to recording, for this call. Decided by the client on 5 Dec 2026 ("automate it, no manual
  // task"), against the 5 Dec security review's advice: the box arrives ticked for every patient except one who said
  // no at sign-up or in their profile (`recordCalls`), and they can always untick it. A box that arrives ticked is a
  // weak consent under the DPDP Act 2023 s.6; counsel to confirm. Until the profile loads (or if it fails) it is empty.
  const profile = useApiResource(
    status === "PATIENT" ? "patient-profile" : null,
    getMyProfile,
  );
  // their choice for this call is kept on the device, so a box they unticked stays unticked when they rejoin
  const [chosen, setChosen] = useState<boolean | null>(() =>
    readRecordingChoice(appointmentId),
  );
  const choose = (yes: boolean) => {
    setChosen(yes);
    saveRecordingChoice(appointmentId, yes);
  };
  const record = chosen ?? profile.data?.recordCalls ?? false;
  const home = homePathFor(isDoctor ? "DOCTOR" : "PATIENT");
  // each dashboard's first section: the doctor's Today, the patient's Home
  const homeLabel = isDoctor ? "Today" : "Home";

  // signed out: sign in, then come straight back to this call (replace, so Back skips the guard)
  useEffect(() => {
    if (signedOut) router.replace(signInHref);
  }, [signedOut, signInHref, router]);

  const join = async () => {
    // the pill keeps its colour while joining (no disabled), so a second tap is ignored here
    if (joining) return;
    setJoining(true);
    setJoinError(null);
    try {
      setStage({
        name: "live",
        room: await joinVideoConsultation(
          appointmentId,
          isDoctor ? undefined : record,
        ),
      });
    } catch (caught) {
      setJoinError(errorMessage(caught));
    } finally {
      setJoining(false);
    }
  };

  const endForEveryone = async () => {
    await endVideoConsultation(appointmentId);
    setConfirmingEnd(false);
    setStage({ name: "ended" });
  };

  const live = stage.name === "live";

  return (
    <main className={styles.room} data-live={live}>
      <header className={styles.header}>
        <div className={styles.brand}>
          <Wordmark height={34} />
          <span className={styles.divider} aria-hidden="true" />
          <span className={styles.headerTitle}>Consultation</span>
        </div>
      </header>

      {signedOut && (
        <div className={styles.prejoin}>
          <h1 className="sr-only">Sign in to join your consultation</h1>
          <ErrorNotice message="Sign in to join your consultation." />
          <Link href={signInHref} className={styles.secondaryButton}>
            Sign in
          </Link>
        </div>
      )}

      {!status && (
        <div className={styles.prejoin}>
          <LoadingSkeleton />
        </div>
      )}

      {status && !signedOut && stage.name === "before" && (
        <PreJoin
          seenBy={isDoctor ? "your patient" : "your doctor"}
          joining={joining}
          error={joinError}
          home={home}
          onJoin={join}
          record={isDoctor ? undefined : record}
          onRecord={choose}
        />
      )}

      {live && (
        <div className={styles.stage}>
          {loadedLink !== stage.room.joinLink && (
            <p className={styles.frameWait} role="status">
              Opening the video room. This can take a few seconds.
            </p>
          )}
          <iframe
            className={styles.frame}
            title="Video consultation"
            src={stage.room.joinLink}
            onLoad={() => setLoadedLink(stage.room.joinLink)}
            allow="camera; microphone; display-capture; autoplay; fullscreen; clipboard-write"
          />
          {/* the app's own call controls, in a carbon bar under the video (the design's .controls) */}
          <div className={styles.controls}>
            <span className={styles.controlsSide} aria-hidden="true" />
            <div className={styles.controlsCenter}>
              {stage.room.role === "doctor" && (
                <button
                  type="button"
                  className={styles.endButton}
                  onClick={() => setConfirmingEnd(true)}
                >
                  <PhoneDisconnect size={18} aria-hidden="true" /> End
                  consultation
                </button>
              )}
            </div>
            <div className={styles.controlsSideRight}>
              <button
                type="button"
                className={styles.leaveButton}
                // the doctor's call has its own tab: leaving shows the way back to the prescription
                onClick={() =>
                  isDoctor
                    ? setStage({ name: "ended", left: true })
                    : router.push(home)
                }
              >
                <SignOut size={18} aria-hidden="true" /> Leave
              </button>
            </div>
          </div>
        </div>
      )}

      {stage.name === "ended" && (
        <CallEnded
          home={home}
          homeLabel={homeLabel}
          doctorPage={
            isDoctor
              ? `/doctor-dashboard/consultations/${appointmentId}`
              : undefined
          }
          left={stage.left}
        />
      )}

      <EndConsultationSheet
        open={confirmingEnd}
        onClose={() => setConfirmingEnd(false)}
        onEnd={endForEveryone}
      />
    </main>
  );
}
