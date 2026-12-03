/**
 * Onboarding's answers, question by question (the web's src/app/onboarding/components/questions/*, same
 * order, options and words): name and email, gender, age (18 to 90), height, weight with the BMI, past
 * attempts, conditions, consent (the four care consents in one tick; the AI scribe and WhatsApp updates
 * each a separate, optional choice that starts unticked), and the first step. The web's rulers become a
 * typed number with minus and plus beside it: a slider without a native module would be a worse control.
 */

import { useState } from "react";
import { View } from "react-native";
import { AGE_MAX, AGE_MIN, HEIGHT_FROM_CM, WEIGHT_FROM_KG, conditionsFor } from "@/app/onboarding/onboardingOptions";
import { bmiOf, visibleConditionCodes, type DraftChanges, type OnboardingDraft, type Problem } from "@/app/onboarding/onboardingDraft";
import { kgTo, setUnits, toKg, useUnits } from "@/lib/units/measurementUnits";
import type { CarePackage } from "@/types/carePackage";
import type { ConsentType, Gender, OnboardingConfig, OnboardingStepAnswer } from "@/types/onboarding";
import type { LabPackage } from "@/types/labTest";
import { Button, Card, Choice, Field, RangeBar, RoundButton, Row, Segmented, Sheet, Text, space } from "@m/kit";
import { CarePackageStep } from "@m/features/lab-booking/CarePackageStep";

type Update = (changes: DraftChanges) => void;
const fieldError = (problem: Problem | null, field: NonNullable<Problem["field"]>) => (problem?.field === field ? problem.message : null);

/** Question 1: first name, optional last name and email. */
export function NameQuestion({ draft, problem, update }: { draft: OnboardingDraft; problem: Problem | null; update: Update }) {
  return (
    <View style={{ gap: space.md }}>
      <Field
        label="First name"
        value={draft.firstName}
        onChangeText={(firstName) => update({ firstName })}
        autoComplete="given-name"
        textContentType="givenName"
        autoCapitalize="words"
        error={fieldError(problem, "firstName")}
        autoFocus={!draft.firstName}
        returnKeyType="next"
      />
      <Field label="Last name (optional)" value={draft.lastName} onChangeText={(lastName) => update({ lastName })} autoComplete="family-name" textContentType="familyName" autoCapitalize="words" />
      <Field
        label="Email"
        value={draft.email}
        onChangeText={(email) => update({ email })}
        placeholder="you@example.com"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        error={fieldError(problem, "email")}
      />
    </View>
  );
}

/** Question 2: one answer, which moves on by itself a beat after the tap. */
export function GenderQuestion({ genders, draft, update, pickThenGo }: { genders: OnboardingConfig["genders"]; draft: OnboardingDraft; update: Update; pickThenGo: (answer: OnboardingStepAnswer) => void }) {
  return (
    <View style={{ gap: space.sm }} accessibilityRole="radiogroup" accessibilityLabel="Gender">
      {genders.map((gender) => (
        <Choice
          key={gender.code}
          label={gender.label}
          selected={draft.gender === gender.code}
          onPress={() => {
            const picked = gender.code as Gender;
            update({ gender: picked });
            pickThenGo({ step: 2, gender: picked });
          }}
        />
      ))}
    </View>
  );
}

/** Where the steppers start counting from when nothing is typed yet; never shown as an answer. */
const AGE_FROM = 34;

/** Question 3: age in years, typed or stepped (18 to 90). Under 18 is refused: inrange is for adults. */
export function AgeQuestion({ draft, problem, update }: { draft: OnboardingDraft; problem: Problem | null; update: Update }) {
  const ageNumber = draft.age ? Number(draft.age) : null;
  const stepAge = (direction: 1 | -1) =>
    update((current) => {
      const from = current.age ? Number(current.age) : AGE_FROM;
      return { age: String(Math.min(AGE_MAX, Math.max(AGE_MIN, from + direction))) };
    });
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: space.md }}>
      <View style={{ paddingTop: 26 }}>
        <RoundButton glyph="−" label="One year less" disabled={ageNumber !== null && ageNumber <= AGE_MIN} onPress={() => stepAge(-1)} />
      </View>
      <View style={{ flex: 1 }}>
        <Field
          label={`Age, ${AGE_MIN} to ${AGE_MAX}`}
          value={draft.age}
          onChangeText={(text) => update({ age: text.replace(/\D/g, "").slice(0, 3) })}
          placeholder="Your age"
          keyboardType="number-pad"
          maxLength={3}
          error={fieldError(problem, "ageYears")}
          style={{ textAlign: "center" }}
          autoFocus={!draft.age}
        />
      </View>
      <View style={{ paddingTop: 26 }}>
        <RoundButton glyph="+" label="One year more" disabled={ageNumber !== null && ageNumber >= AGE_MAX} onPress={() => stepAge(1)} />
      </View>
    </View>
  );
}

const CM_PER_INCH = 2.54;
const HEIGHT_CM = { min: 137, max: 213 };
const WEIGHT_KG = { min: 30, max: 250 };
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** A typed number that commits valid values as they are typed and clamps on leaving the box (the web's NumberBox). */
function NumberEntry({ label, value, min, max, unit, decimals, placeholder, onChange }: { label: string; value: number | null; min: number; max: number; unit: string; decimals: boolean; placeholder: string; onChange: (value: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = value === null ? "" : String(Math.round(value * 10) / 10);
  return (
    <Field
      label={`${label}, ${unit}`}
      value={draft ?? shown}
      placeholder={placeholder}
      keyboardType={decimals ? "decimal-pad" : "number-pad"}
      maxLength={5}
      selectTextOnFocus
      onChangeText={(text) => {
        const clean = text.replace(decimals ? /[^\d.]/g : /\D/g, "");
        setDraft(clean);
        const typed = Number(clean);
        if (clean !== "" && Number.isFinite(typed) && typed >= min && typed <= max) onChange(typed);
      }}
      onBlur={() => {
        const typed = Number(draft);
        if (draft !== null && draft !== "" && Number.isFinite(typed)) onChange(clamp(typed, min, max));
        setDraft(null);
      }}
      hint={`${min} to ${max} ${unit}`}
    />
  );
}

/** Question 4: height, in feet and inches or centimetres (remembered for this visit by measurementUnits). */
export function HeightQuestion({ draft, update }: { draft: OnboardingDraft; update: Update }) {
  const units = useUnits();
  const cm = draft.heightCm;
  const inchMin = Math.ceil(HEIGHT_CM.min / CM_PER_INCH);
  const inchMax = Math.floor(HEIGHT_CM.max / CM_PER_INCH);
  const totalInches = cm === null ? null : Math.round(cm / CM_PER_INCH);
  const nudge = (direction: 1 | -1) => {
    if (units.height === "cm") update({ heightCm: clamp(Math.round(cm ?? HEIGHT_FROM_CM) + direction, HEIGHT_CM.min, HEIGHT_CM.max) });
    else update({ heightCm: clamp(Math.round((cm ?? HEIGHT_FROM_CM) / CM_PER_INCH) + direction, inchMin, inchMax) * CM_PER_INCH });
  };
  return (
    <View style={{ gap: space.md }}>
      <Segmented
        label="Height unit"
        value={units.height}
        options={[
          { value: "ftin", label: "ft", spoken: "Feet and inches" },
          { value: "cm", label: "cm", spoken: "Centimetres" },
        ]}
        onChange={(next) => {
          setUnits({ height: next });
          if (cm !== null) update({ heightCm: next === "cm" ? Math.round(cm) : Math.round(cm / CM_PER_INCH) * CM_PER_INCH });
        }}
      />
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: space.md }}>
        <View style={{ paddingTop: 26 }}>
          <RoundButton glyph="−" label={units.height === "cm" ? "One centimetre less" : "One inch less"} onPress={() => nudge(-1)} />
        </View>
        <View style={{ flex: 1, flexDirection: "row", gap: space.sm }}>
          {units.height === "cm" ? (
            <View style={{ flex: 1 }}>
              <NumberEntry label="Height" unit="cm" value={cm === null ? null : Math.round(cm)} min={HEIGHT_CM.min} max={HEIGHT_CM.max} decimals={false} placeholder="Your height" onChange={(heightCm) => update({ heightCm })} />
            </View>
          ) : (
            <>
              <View style={{ flex: 1 }}>
                <Field
                  label="Feet"
                  value={totalInches === null ? "" : String(Math.floor(totalInches / 12))}
                  placeholder="5"
                  keyboardType="number-pad"
                  maxLength={1}
                  selectTextOnFocus
                  onChangeText={(text) => {
                    const feet = Number(text.replace(/\D/g, ""));
                    if (!text || !Number.isFinite(feet)) return;
                    const inches = totalInches === null ? 0 : totalInches % 12;
                    update({ heightCm: clamp(feet * 12 + inches, inchMin, inchMax) * CM_PER_INCH });
                  }}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Field
                  label="Inches"
                  value={totalInches === null ? "" : String(totalInches % 12)}
                  placeholder="4"
                  keyboardType="number-pad"
                  maxLength={2}
                  selectTextOnFocus
                  onChangeText={(text) => {
                    const inches = Number(text.replace(/\D/g, ""));
                    if (!text || !Number.isFinite(inches) || inches > 11) return;
                    const feet = totalInches === null ? 5 : Math.floor(totalInches / 12);
                    update({ heightCm: clamp(feet * 12 + inches, inchMin, inchMax) * CM_PER_INCH });
                  }}
                />
              </View>
            </>
          )}
        </View>
        <View style={{ paddingTop: 26 }}>
          <RoundButton glyph="+" label={units.height === "cm" ? "One centimetre more" : "One inch more"} onPress={() => nudge(1)} />
        </View>
      </View>
      {units.height === "ftin" ? <Text variant="small" tone="ink3">4 feet 6 inches to 7 feet</Text> : null}
    </View>
  );
}

/** The BMI from the height and weight answers, against the Indian healthy range. */
export function BmiReadout({ bmi }: { bmi: number | null }) {
  return (
    <View style={{ gap: space.xs }}>
      {bmi !== null ? <RangeBar name="Your BMI" value={bmi} unit="kg/m²" low={18.5} high={23} min={15} max={40} /> : <Text variant="bodyStrong">Your BMI</Text>}
      <Text variant="small" tone="ink3">Indian guidelines put the healthy range at 18.5 to 23.</Text>
    </View>
  );
}

/** Question 5: weight in kg or lb, with the BMI it gives. */
export function WeightQuestion({ draft, update }: { draft: OnboardingDraft; update: Update }) {
  const units = useUnits();
  const unit = units.weight;
  const kg = draft.weightKg;
  const displayMin = Math.ceil(kgTo(WEIGHT_KG.min, unit));
  const displayMax = Math.floor(kgTo(WEIGHT_KG.max, unit));
  const nudge = (direction: 1 | -1) => update({ weightKg: toKg(clamp(Math.round(kgTo(kg ?? WEIGHT_FROM_KG, unit)) + direction, displayMin, displayMax), unit) });
  return (
    <View style={{ gap: space.md }}>
      <Segmented
        label="Weight unit"
        value={unit}
        options={[
          { value: "kg", label: "kg", spoken: "Kilograms" },
          { value: "lb", label: "lb", spoken: "Pounds" },
        ]}
        onChange={(next) => {
          setUnits({ weight: next });
          if (kg !== null) update({ weightKg: toKg(Math.round(kgTo(kg, next)), next) });
        }}
      />
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: space.md }}>
        <View style={{ paddingTop: 26 }}>
          <RoundButton glyph="−" label={`One ${unit === "kg" ? "kilogram" : "pound"} less`} onPress={() => nudge(-1)} />
        </View>
        <View style={{ flex: 1 }}>
          <NumberEntry
            key={unit}
            label="Weight"
            unit={unit}
            value={kg === null ? null : kgTo(kg, unit)}
            min={displayMin}
            max={displayMax}
            decimals
            placeholder="Your weight"
            onChange={(typed) => update({ weightKg: toKg(typed, unit) })}
          />
        </View>
        <View style={{ paddingTop: 26 }}>
          <RoundButton glyph="+" label={`One ${unit === "kg" ? "kilogram" : "pound"} more`} onPress={() => nudge(1)} />
        </View>
      </View>
      <Card>
        <BmiReadout bmi={bmiOf(draft.heightCm ?? HEIGHT_FROM_CM, draft.weightKg)} />
      </Card>
    </View>
  );
}

/** Question 6: what the patient has tried before (many answers; a first attempt clears the rest). */
export function ExperienceQuestion({ experiences, selected, onToggle }: { experiences: OnboardingConfig["experiences"]; selected: string[]; onToggle: (code: string) => void }) {
  return (
    <View style={{ gap: space.sm }} accessibilityLabel="Previous experience">
      {experiences.map((experience) => (
        <Choice key={experience.code} multi label={experience.label} selected={selected.includes(experience.code)} onPress={() => onToggle(experience.code)} />
      ))}
    </View>
  );
}

const NONE = "NONE";

/** Question 7: health conditions, "None of these", and a box for "Something else" (PCOS is not asked of men). */
export function ConditionsQuestion({ config, draft, problem, update }: { config: OnboardingConfig; draft: OnboardingDraft; problem: Problem | null; update: Update }) {
  const shown = visibleConditionCodes(draft, config);
  const options = [...conditionsFor(config.conditions, draft.gender).map((c) => ({ value: c.code, label: c.label })), { value: NONE, label: "None of these" }];
  const selected = draft.noConditions ? [NONE] : shown;
  return (
    <View style={{ gap: space.sm }} accessibilityLabel="Conditions">
      {options.map((option) => (
        <Choice
          key={option.value}
          multi
          label={option.label}
          selected={selected.includes(option.value)}
          onPress={() => {
            if (option.value === NONE) update({ noConditions: !draft.noConditions, conditionCodes: [], otherText: "" });
            else
              update({
                noConditions: false,
                conditionCodes: draft.conditionCodes.includes(option.value) ? draft.conditionCodes.filter((code) => code !== option.value) : [...draft.conditionCodes, option.value],
              });
          }}
        />
      ))}
      {shown.includes("OTHER") && !draft.noConditions ? (
        <Field
          label="What is it?"
          value={draft.otherText}
          placeholder="What is it? For example, asthma"
          onChangeText={(otherText) => update({ otherText })}
          error={fieldError(problem, "otherText")}
          autoFocus
        />
      ) : null}
    </View>
  );
}

/** Question 8: one tick for the consents care needs, the documents behind "Read them", and the optional choices. */
export function ConsentQuestion({ consents, draft, update }: { consents: OnboardingConfig["consents"]; draft: OnboardingDraft; update: Update }) {
  const [openDocument, setOpenDocument] = useState<ConsentType | null>(null);
  const [reading, setReading] = useState(false);
  const required = consents.filter((consent) => consent.required).map((consent) => consent.type);
  const titleOf = (type: ConsentType | null) => consents.find((consent) => consent.type === type)?.title ?? "";
  const allRequired = required.every((type) => draft.consents.includes(type));
  const shownConsent = consents.find((consent) => consent.type === openDocument);
  const toggle = (type: ConsentType) => update({ consents: draft.consents.includes(type) ? draft.consents.filter((t) => t !== type) : [...draft.consents, type] });

  return (
    <View style={{ gap: space.md }}>
      <Choice
        multi
        selected={allRequired}
        label="I agree to the terms, privacy notice, use of my health details and video consultations."
        onPress={() =>
          update({ consents: allRequired ? draft.consents.filter((type) => !required.includes(type)) : [...new Set([...draft.consents, ...required])] })
        }
        testID="consent-required"
      />
      <Button kind="quiet" full={false} label={reading ? "Hide them" : "Read them"} onPress={() => setReading((now) => !now)} />
      {reading ? (
        <Card style={{ paddingVertical: space.xs, gap: 0 }}>
          {required.map((type, index) => (
            <Row key={type} title={titleOf(type)} last={index === required.length - 1} onPress={() => setOpenDocument(type)} />
          ))}
        </Card>
      ) : null}
      {consents.some((consent) => consent.type === "AI") ? (
        <Choice multi selected={draft.consents.includes("AI")} label="Optional. Let an AI scribe transcribe my video calls to draft my doctor's notes." onPress={() => toggle("AI")}>
          <Button kind="quiet" full={false} label="About the AI scribe" onPress={() => setOpenDocument("AI")} />
        </Choice>
      ) : null}
      {consents.some((consent) => consent.type === "WHATSAPP") ? (
        <Choice
          multi
          selected={draft.consents.includes("WHATSAPP")}
          label="Optional. Updates about my care from inrange on WhatsApp: bookings, blood tests, any prescription, orders and reminders."
          onPress={() => toggle("WHATSAPP")}
        >
          <Button kind="quiet" full={false} label="About WhatsApp updates" onPress={() => setOpenDocument("WHATSAPP")} />
        </Choice>
      ) : null}
      <Sheet open={!!openDocument} onClose={() => setOpenDocument(null)} title={titleOf(openDocument)}>
        {shownConsent ? (
          <>
            <Text variant="bodyStrong">{shownConsent.line}</Text>
            <Text variant="body">{shownConsent.more}</Text>
          </>
        ) : null}
        <Button kind="ghost" label="Close" onPress={() => setOpenDocument(null)} />
      </Sheet>
    </View>
  );
}

/** Question 9, the choice itself: the care package with home blood tests, and the way out for a recent report. */
export function FirstStepChoice({ onLab, onUpload }: { onLab: (chosen: { care: CarePackage; lab: LabPackage; paid?: boolean }) => void; onUpload: () => void }) {
  return (
    <View style={{ gap: space.md }}>
      {/* someone who has paid comes here only to choose the time: straight on */}
      <CarePackageStep onChoose={onLab} autoStart />
      <Card style={{ paddingVertical: space.xs, gap: 0 }}>
        <Row title="Have a recent blood report?" detail="Upload it instead, from the last 3 months." last onPress={onUpload} />
      </Card>
    </View>
  );
}
