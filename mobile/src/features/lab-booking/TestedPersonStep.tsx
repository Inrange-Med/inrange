/**
 * Book a home test: who is being tested (the web's features/lab-booking/components/TestedPersonStep.tsx,
 * same words and checks). Shown only when the profile or the onboarding answers leave something missing,
 * or the patient taps Change on the review. Redcliffe needs every field and records only male or female;
 * the lab's rules and the package's own limits are checked here, before a time is chosen.
 */

import { useState } from "react";
import { View } from "react-native";
import { labPatientProblem } from "@/lib/validation/labBookingRules";
import type { LabPatientDraft } from "@m/features/lab-booking/useLabBookingFlow";
import type { LabPackage, LabPatient, LabPatientGender } from "@/types/labTest";
import { Button, Field, Notice, Segmented, Text, space } from "@m/kit";

/** The first thing wrong with the form, in words, or null when Redcliffe will accept it. */
function problemWith(draft: LabPatientDraft, labPackage: LabPackage) {
  const general = labPatientProblem({ ...draft, gender: draft.gender ?? ("" as LabPatientGender) });
  if (general) return general;
  if (labPackage.ageRange && (draft.age < labPackage.ageRange.min || draft.age > labPackage.ageRange.max))
    return `${labPackage.name} is for ages ${labPackage.ageRange.min} to ${labPackage.ageRange.max}.`;
  if (labPackage.forGender !== "Both" && labPackage.forGender !== draft.gender)
    return `${labPackage.name} is for ${labPackage.forGender === "Female" ? "women" : "men"} only.`;
  return null;
}

/** The draft as a finished person when nothing is missing or wrong, else null (the step is shown). */
export function readyPatient(draft: LabPatientDraft, labPackage: LabPackage): LabPatient | null {
  if (problemWith(draft, labPackage) || !draft.gender) return null;
  return { ...draft, name: draft.name.trim(), email: draft.email.trim(), gender: draft.gender };
}

export function TestedPersonStep({ initial, labPackage, onSave }: { initial: LabPatientDraft; labPackage: LabPackage; onSave: (patient: LabPatient) => void }) {
  const [draft, setDraft] = useState(initial);
  const [tried, setTried] = useState(false);
  const problem = problemWith(draft, labPackage);
  const set = (changes: Partial<LabPatientDraft>) => setDraft((current) => ({ ...current, ...changes }));

  const submit = () => {
    setTried(true);
    if (problem || !draft.gender) return;
    onSave({ ...draft, name: draft.name.trim(), email: draft.email.trim(), gender: draft.gender });
  };

  return (
    <View style={{ gap: space.md }}>
      <Text variant="body">For the sample and the report.</Text>
      <Field label="Full name" value={draft.name} onChangeText={(name) => set({ name })} autoComplete="name" textContentType="name" autoCapitalize="words" />
      <Field
        label="Age"
        value={draft.age ? String(draft.age) : ""}
        onChangeText={(text) => set({ age: Number(text.replace(/\D/g, "").slice(0, 3)) })}
        keyboardType="number-pad"
        maxLength={3}
      />
      <View style={{ gap: space.sm }}>
        <Text variant="smallStrong" tone="ink">Gender</Text>
        <Segmented<LabPatientGender>
          label="Gender"
          value={draft.gender}
          options={[
            { value: "Male", label: "Male" },
            { value: "Female", label: "Female" },
          ]}
          onChange={(gender) => set({ gender })}
        />
      </View>
      <Field
        label="Mobile number"
        hint="The collector calls this number."
        value={draft.mobile}
        onChangeText={(text) => set({ mobile: text.replace(/\D/g, "").slice(0, 10) })}
        keyboardType="number-pad"
        maxLength={10}
        autoComplete="tel"
        textContentType="telephoneNumber"
      />
      <Field
        label="Email"
        value={draft.email}
        onChangeText={(email) => set({ email })}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
      />
      {tried && problem ? <Notice tone="error" title={problem} /> : null}
      <Button label="Continue" onPress={submit} testID="person-continue" />
    </View>
  );
}
