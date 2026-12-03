/**
 * Booking a home blood test: the current step of `flow` (useLabBookingFlow, the web hook's app copy), the
 * app's version of src/features/lab-booking/LabBookingFlow.tsx. Steps: package (LabPackageStep, or
 * CarePackageStep in onboarding), address, person (skipped when the profile or onboarding answers fill it
 * in completely), time, then review and pay. The host draws the heading and Back, stepping through these
 * with flow.back, so the same steps sit in onboarding and in /lab-tests/book.
 */

import type { ReactNode } from "react";
import { patientFromProfile, type LabBookingState, type LabPatientDraft } from "@m/features/lab-booking/useLabBookingFlow";
import { getSessionUser } from "@/lib/session/authSession";
import { getMyProfile } from "@/services/patientProfileService";
import type { LabBooking } from "@/types/labTest";
import { Skeleton, useLoad } from "@m/kit";
import { CarePackageStep } from "./CarePackageStep";
import { CollectionAddressStep } from "./CollectionAddressStep";
import { CollectionTimeStep } from "./CollectionTimeStep";
import { LabPackageStep } from "./LabPackageStep";
import { ReviewAndPayStep } from "./ReviewAndPayStep";
import { TestedPersonStep, readyPatient } from "./TestedPersonStep";

/** The profile fills in the person step; a missing profile only means typing the details. */
const loadProfile = () => getMyProfile().catch(() => null);
const noProfile = async () => null;

export function LabBookingSteps({
  flow,
  onPay,
  onBooked,
  initialPatient,
  beforePay,
}: {
  flow: LabBookingState;
  onPay: (booking: LabBooking) => void;
  onBooked: (booking: LabBooking) => void;
  /** the person step's starting answers; without it they come from the patient's profile */
  initialPatient?: LabPatientDraft;
  beforePay?: ReactNode;
}) {
  const profile = useLoad(initialPatient ? noProfile : loadProfile, [Boolean(initialPatient)]);
  const { step, chosenPackage, address } = flow;
  const startingPatient = profile.loading && !initialPatient ? null : (initialPatient ?? patientFromProfile(profile.data, getSessionUser()?.mobile ?? ""));

  if (step === "package")
    return flow.mode === "onboarding" ? (
      <CarePackageStep onChoose={flow.chooseCarePackage} />
    ) : (
      <LabPackageStep chosenCode={chosenPackage?.code ?? null} onChoose={flow.choosePackage} />
    );
  if (step === "address")
    return (
      <CollectionAddressStep
        chosenId={address?.id ?? null}
        onChoose={(chosen) => flow.chooseAddress(chosen, startingPatient && chosenPackage ? readyPatient(startingPatient, chosenPackage) : null)}
      />
    );
  if (step === "patient" && chosenPackage)
    return !startingPatient && !flow.patient ? (
      <Skeleton height={320} />
    ) : (
      <TestedPersonStep initial={flow.patient ?? startingPatient!} labPackage={chosenPackage} onSave={flow.savePatient} />
    );
  if (step === "time" && address && chosenPackage) return <CollectionTimeStep addressId={address.id} labPackage={chosenPackage} onChoose={flow.chooseSlot} />;
  if (step === "review") return <ReviewAndPayStep flow={flow} onPay={onPay} onBooked={onBooked} beforePay={beforePay} />;
  return null;
}
