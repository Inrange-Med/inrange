import * as Application from "expo-application";
import * as LocalAuthentication from "expo-local-authentication";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useState } from "react";
import { Linking, StyleSheet, View } from "react-native";
import { errorMessage } from "@/lib/http/apiClient";
import { CONSENTS } from "@/lib/onboarding/answerLists";
import { kgTo, toCm, toKg } from "@/lib/units/measurementUnits";
import { clearSession, getAccessToken, getSessionUser, updateSessionUser } from "@/lib/session/authSession";
import { logout } from "@/services/authService";
import { contactSupport, getMyProfile, updateHealthDetails, updatePersonalDetails, updatePrivacyConsent, updateReminderSettings } from "@/services/patientProfileService";
import type { PatientProfile } from "@/types/patientProfile";
import { Button, Card, Facts, Field, Notice, Row, Screen, SectionLabel, Segmented, Sheet, SheetBody, Skeleton, SwitchRow, Text, color, space, useLoad } from "@m/kit";
import { readAppLock, setAppLock } from "@m/lib/AppLock";

const SITE = "https://inrangemed.com";
type Panel = "details" | "health" | "plan" | "notify" | "privacy" | "help";
const TITLES: Record<Panel, string> = {
  details: "Personal details",
  health: "Health profile",
  plan: "Plan and payments",
  notify: "Reminders",
  privacy: "Privacy and security",
  help: "Help and support",
};
type Changes = Partial<PatientProfile>;

/** "+91 98765 43210" from whatever shape the backend stored the number in. */
function spacedMobile(phone: string) {
  const digits = phone.replace(/\D/g, "").slice(-10);
  return digits.length === 10 ? `+91 ${digits.slice(0, 5)} ${digits.slice(5)}` : phone;
}
/** "On, by WhatsApp and email", for the Reminders row. */
function remindersLine(profile: PatientProfile) {
  if (!profile.remindersEnabled) return "Off";
  const channels = [profile.whatsappReminders && "WhatsApp", profile.emailReminders && "email"].filter(Boolean);
  return channels.length ? `On, by ${channels.join(" and ")}` : "On";
}

/** Name, email and age (web: PersonalDetailsForm). The mobile number signs the patient in, so it is sent unchanged. */
function PersonalDetails({ profile, onSaved }: { profile: PatientProfile; onSaved: (c: Changes) => void }) {
  const [firstWord, ...otherWords] = profile.fullName.trim().split(/\s+/);
  const [form, setForm] = useState({ firstName: firstWord ?? "", lastName: otherWords.join(" "), email: profile.email, age: profile.age ? String(profile.age) : "" });
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const age = Number(form.age);
  const errors = {
    firstName: !form.firstName.trim() ? "Add your first name." : "",
    email: form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email) ? "This email does not look complete." : "",
    age: form.age && (!Number.isInteger(age) || age < 18 || age > 100) ? "inrange is for adults aged 18 and over." : "",
  };
  const set = (key: keyof typeof form) => (value: string) => setForm({ ...form, [key]: value });
  const save = async () => {
    setTried(true);
    if (Object.values(errors).some(Boolean)) return;
    setBusy(true);
    setSaveError(null);
    const changes = { fullName: [form.firstName.trim(), form.lastName.trim()].filter(Boolean).join(" "), email: form.email.trim(), phone: profile.phone, age: form.age ? age : null };
    try {
      await updatePersonalDetails(changes);
      updateSessionUser({ fullName: changes.fullName });
      onSaved(changes);
    } catch (caught) {
      setSaveError(errorMessage(caught));
      setBusy(false);
    }
  };
  return (
    <SheetBody>
      <Field label="First name" autoComplete="given-name" textContentType="givenName" value={form.firstName} onChangeText={set("firstName")} error={tried ? errors.firstName : null} />
      <Field label="Last name" autoComplete="family-name" textContentType="familyName" value={form.lastName} onChangeText={set("lastName")} />
      <Field label="Email" keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="emailAddress" value={form.email} onChangeText={set("email")} error={tried ? errors.email : null} hint="For invoices and your data copy." />
      <Field label="Age" keyboardType="number-pad" maxLength={3} value={form.age} onChangeText={set("age")} error={tried ? errors.age : null} />
      <Text variant="small" tone="ink3">Your mobile number signs you in, so it changes only through your care team.</Text>
      {saveError ? <Notice tone="error" title={saveError} /> : null}
      <Button label={busy ? "Saving" : "Save"} busy={busy} onPress={save} />
    </SheetBody>
  );
}

const oneDecimal = (n: number) => String(Math.round(n * 10) / 10);
const parse = (text: string) => (text.trim() ? Number(text.replace(",", ".")) : NaN);
function heightText(cm: number | null) {
  if (!cm) return { cm: "", feet: "", inches: "" };
  const totalInches = Math.round(cm / 2.54);
  return { cm: oneDecimal(cm), feet: String(Math.floor(totalInches / 12)), inches: String(totalInches % 12) };
}

/**
 * Conditions, height and weight, with the BMI (web: HealthProfileForm). The units switch as on the web;
 * the web remembers the choice in the browser, the app starts each time from kg and feet and inches.
 */
function HealthProfile({ profile, onSaved }: { profile: PatientProfile; onSaved: (c: Changes) => void }) {
  const [weightUnit, setWeightUnit] = useState<"kg" | "lb">("kg");
  const [heightUnit, setHeightUnit] = useState<"ftin" | "cm">("ftin");
  const [conditions, setConditions] = useState(profile.conditions);
  const [weight, setWeight] = useState(profile.weightKg ? oneDecimal(profile.weightKg) : "");
  const [height, setHeight] = useState(() => heightText(profile.heightCm));
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const weightKg = weight.trim() ? toKg(parse(weight), weightUnit) : null;
  const heightCm =
    heightUnit === "cm"
      ? height.cm.trim()
        ? parse(height.cm)
        : null
      : height.feet.trim() || height.inches.trim()
        ? toCm((parse(height.feet) || 0) * 12 + (parse(height.inches) || 0), "in")
        : null;
  const errors = {
    weight: weightKg !== null && !(weightKg >= 30 && weightKg <= 250) ? "Check the number: it looks outside the usual range." : "",
    height: heightCm !== null && !(heightCm >= 120 && heightCm <= 230) ? "Check your height: it looks outside the usual range." : "",
  };
  const bmi = weightKg && heightCm && !errors.weight && !errors.height ? weightKg / (heightCm / 100) ** 2 : null;
  const switchWeight = (unit: "kg" | "lb") => {
    if (weightKg !== null && Number.isFinite(weightKg)) setWeight(oneDecimal(kgTo(weightKg, unit)));
    setWeightUnit(unit);
  };
  const switchHeight = (unit: "ftin" | "cm") => {
    if (heightCm !== null && Number.isFinite(heightCm)) setHeight(heightText(heightCm));
    setHeightUnit(unit);
  };
  const save = async () => {
    setTried(true);
    if (errors.weight || errors.height) return;
    setBusy(true);
    setSaveError(null);
    const changes = {
      conditions: conditions.trim(),
      heightCm: heightCm === null ? null : Math.round(heightCm * 10) / 10,
      weightKg: weightKg === null ? null : Math.round(weightKg * 10) / 10,
    };
    try {
      await updateHealthDetails(changes);
      onSaved(changes);
    } catch (caught) {
      setSaveError(errorMessage(caught));
      setBusy(false);
    }
  };
  return (
    <SheetBody>
      <Field label="Medical conditions" value={conditions} onChangeText={setConditions} placeholder="For example, type 2 diabetes" />
      <View style={styles.unitRow}>
        <Text variant="smallStrong" tone="ink" style={styles.flex}>Weight</Text>
        <Segmented label="Weight unit" value={weightUnit} onChange={switchWeight} options={[{ value: "kg", label: "kg" }, { value: "lb", label: "lb" }]} />
      </View>
      <Field label={`Weight in ${weightUnit}`} keyboardType="decimal-pad" value={weight} onChangeText={setWeight} error={tried ? errors.weight : null} />
      <View style={styles.unitRow}>
        <Text variant="smallStrong" tone="ink" style={styles.flex}>Height</Text>
        <Segmented label="Height unit" value={heightUnit} onChange={switchHeight} options={[{ value: "ftin", label: "ft, in", spoken: "feet and inches" }, { value: "cm", label: "cm" }]} />
      </View>
      {heightUnit === "cm" ? (
        <Field label="Height in cm" keyboardType="number-pad" value={height.cm} onChangeText={(cm) => setHeight({ ...height, cm })} error={tried ? errors.height : null} />
      ) : (
        <View style={styles.pair}>
          <View style={styles.flex}>
            <Field label="Feet" keyboardType="number-pad" maxLength={1} value={height.feet} onChangeText={(feet) => setHeight({ ...height, feet })} error={tried ? errors.height : null} />
          </View>
          <View style={styles.flex}>
            <Field label="Inches" keyboardType="number-pad" maxLength={2} value={height.inches} onChangeText={(inches) => setHeight({ ...height, inches })} />
          </View>
        </View>
      )}
      <Facts items={[{ label: "BMI", value: bmi ? bmi.toFixed(1) : "Not worked out yet" }]} />
      <Text variant="small" tone="ink3">BMI is worked out from your height and weight.</Text>
      {saveError ? <Notice tone="error" title={saveError} /> : null}
      <Button label={busy ? "Saving" : "Save"} busy={busy} onPress={save} />
    </SheetBody>
  );
}

type ReminderKey = "remindersEnabled" | "whatsappReminders" | "emailReminders";
const SWITCHES: { key: ReminderKey; label: string }[] = [
  { key: "remindersEnabled", label: "Enable reminders" },
  { key: "whatsappReminders", label: "Updates on WhatsApp" },
  { key: "emailReminders", label: "Email reminders" },
];

/** Switches that save as they flip (web: ReminderSettings). "Updates on WhatsApp" is the WhatsApp consent: always free to turn off. */
function Reminders({ profile, onSaved }: { profile: PatientProfile; onSaved: (c: Changes) => void }) {
  const [settings, setSettings] = useState({ remindersEnabled: profile.remindersEnabled, whatsappReminders: profile.whatsappReminders, emailReminders: profile.emailReminders });
  const [saving, setSaving] = useState<ReminderKey | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const flip = async (key: ReminderKey) => {
    if (saving) return;
    const value = !settings[key];
    setSettings((s) => ({ ...s, [key]: value }));
    setSaving(key);
    setProblem(null);
    try {
      await updateReminderSettings({ [key]: value });
      onSaved({ [key]: value });
    } catch (caught) {
      setSettings((s) => ({ ...s, [key]: !value }));
      setProblem(errorMessage(caught));
    } finally {
      setSaving(null);
    }
  };
  return (
    <SheetBody>
      <Text variant="label">Remind me</Text>
      <View>
        {SWITCHES.map((item, i) => (
          <SwitchRow
            key={item.key}
            title={item.label}
            value={settings[item.key]}
            busy={saving === item.key}
            disabled={item.key === "emailReminders" && !settings.remindersEnabled}
            onChange={() => flip(item.key)}
            last={i === SWITCHES.length - 1}
          />
        ))}
      </View>
      {problem ? <Notice tone="error" title={problem} /> : null}
      <Text variant="small" tone="ink3">{CONSENTS.find((c) => c.type === "WHATSAPP")?.more}</Text>
      <Text variant="small" tone="ink3">Nobody from inrange will ever ask you for a one-time code.</Text>
    </SheetBody>
  );
}

/** The data-processing consent, saved as it flips (web: PrivacySettings), and how signing in works. */
function Privacy({ profile, onSaved }: { profile: PatientProfile; onSaved: (c: Changes) => void }) {
  const [consentGiven, setConsentGiven] = useState(profile.consentGiven);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const flip = async () => {
    if (busy) return;
    const next = !consentGiven;
    setConsentGiven(next);
    setBusy(true);
    setProblem(null);
    try {
      await updatePrivacyConsent(next);
      onSaved({ consentGiven: next });
    } catch (caught) {
      setConsentGiven(!next);
      setProblem(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };
  return (
    <SheetBody>
      <Text variant="label">What you agreed to</Text>
      <SwitchRow title="I consent to the applicable data-processing terms" value={consentGiven} busy={busy} onChange={flip} last />
      {problem ? <Notice tone="error" title={problem} /> : null}
      <Text variant="label">Signing in</Text>
      <Text variant="body">A one-time code to your mobile. No password.</Text>
      <Button kind="quiet" full={false} label="Read the privacy notice" onPress={() => WebBrowser.openBrowserAsync(`${SITE}/privacy/`)} />
    </SheetBody>
  );
}

const RED_FLAGS = "Chest pain, trouble breathing or severe tummy pain";
const FAQ = [
  { q: "How do I contact my care team?", a: "Tap Chat on Home, or Message your care team below or at the end of any guide. Your care team answers, and anything medical goes to your doctor." },
  { q: "What if I miss a dose?", a: "For a tablet, skip the missed one and take the next at the usual time. Never take two together. For anything else, message your care team before taking it." },
];

/** The emergency line first, appointments, two questions, a message to support and the care team's chat (web: HelpAndSupport). */
function Help({ onGo }: { onGo: (path: string) => void }) {
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [openQ, setOpenQ] = useState<string | null>(null);
  const send = async () => {
    setTried(true);
    setSent(false);
    if (!subject.trim() || !message.trim()) return;
    setBusy(true);
    setSendError(null);
    try {
      await contactSupport(subject.trim(), message.trim());
      setSubject("");
      setMessage("");
      setTried(false);
      setSent(true);
    } catch (caught) {
      setSendError(errorMessage(caught));
    }
    setBusy(false);
  };
  return (
    <SheetBody>
      <View style={styles.sos}>
        <Text variant="bodyStrong">{RED_FLAGS}: go to the nearest hospital. inrange is not an emergency service.</Text>
        <Button kind="danger" label="Call 112" onPress={() => Linking.openURL("tel:112")} />
      </View>
      <Row title="Your appointments" detail="Visits and notes" last onPress={() => onGo("/appointments")} />
      {FAQ.map((item) => (
        <View key={item.q}>
          <Row title={item.q} value={openQ === item.q ? "Hide" : "Show"} last onPress={() => setOpenQ(openQ === item.q ? null : item.q)} />
          {openQ === item.q ? <Text variant="body" style={styles.answer}>{item.a}</Text> : null}
        </View>
      ))}
      <Text variant="label">Write to support</Text>
      <Field label="Subject" value={subject} onChangeText={setSubject} placeholder="How can we help?" error={tried && !subject.trim() ? "Add a subject." : null} />
      <Field label="Message" value={message} onChangeText={setMessage} placeholder="Describe your issue" multiline style={styles.message} error={tried && !message.trim() ? "Add a message." : null} />
      {sendError ? <Notice tone="error" title={sendError} /> : null}
      {sent ? <Notice tone="ok" title="Support request submitted." /> : null}
      <Button kind="ghost" label={busy ? "Sending" : "Send message"} busy={busy} onPress={send} />
      <Button label="Message your care team" onPress={() => onGo("/messages")} />
    </SheetBody>
  );
}

/** Face ID / fingerprint lock (app only): on asks the system first; off is one tap. */
function AppLockRow() {
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    readAppLock().then(setOn, () => setOn(false));
  }, []);
  const flip = async (next: boolean) => {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      // a passcode alone is enough (the lock falls back to it); isEnrolledAsync only counts biometrics
      if (next && (await LocalAuthentication.getEnrolledLevelAsync()) === LocalAuthentication.SecurityLevel.NONE) {
        setNote("Set up Face ID, a fingerprint or a screen lock in this phone's settings first, then turn this on.");
        return;
      }
      if (await setAppLock(next)) setOn(next);
    } catch {
      setNote("The lock did not change. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <SwitchRow
        title="App lock"
        detail="Ask for Face ID, fingerprint or your phone's passcode when you come back to inrange after a minute away"
        value={on ?? false}
        disabled={on === null}
        busy={busy}
        onChange={flip}
      />
      {note ? <Text variant="small" tone="high" accessibilityLiveRegion="polite" style={styles.lockNote}>{note}</Text> : null}
    </>
  );
}

/**
 * Profile (web: patient-dashboard/profile ProfileView and its sheets): who the patient is, their plan and
 * settings as rows that each open one sheet; then the app's own rows (app lock, privacy notice, terms),
 * sign out, delete account (two taps from the tab, as Apple requires) and the version.
 */
export default function Profile() {
  const resource = useLoad(getMyProfile);
  const [local, setLocal] = useState<Changes>({});
  const [panel, setPanel] = useState<Panel>("details");
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const profile = resource.data ? { ...resource.data, ...local } : null;
  const close = () => setOpen(false);
  const saved = (changes: Changes) => setLocal((current) => ({ ...current, ...changes }));
  const savedAndClose = (changes: Changes) => {
    saved(changes);
    close();
  };
  const show = (id: Panel) => {
    setPanel(id);
    setOpen(true);
  };
  const go = (path: string) => {
    close();
    router.push(path);
  };
  const signOut = () => {
    setLeaving(true);
    const token = getAccessToken();
    if (token) logout(token);
    clearSession();
    router.replace("/sign-in");
  };

  const version = `inrange for patients, version ${Application.nativeApplicationVersion ?? "1.0"}${Application.nativeBuildVersion ? ` (${Application.nativeBuildVersion})` : ""}`;
  const name = profile?.fullName || getSessionUser()?.fullName || "Your account";
  const mobile = profile?.phone || getSessionUser()?.mobile || "";
  const active = profile ? profile.planStatus.trim().toLowerCase() === "active" : false;

  return (
    <Screen
      back={false}
      title={name}
      subtitle={mobile ? spacedMobile(mobile) : undefined}
      onRefresh={async () => {
        setLocal({});
        await resource.reload();
      }}
    >
      {!profile ? (
        resource.error ? (
          <Notice tone="error" title="Your profile did not load." body={resource.error} action="Try again" onAction={resource.reload} />
        ) : (
          <>
            <Skeleton height={180} />
            <Skeleton height={180} />
          </>
        )
      ) : (
        <>
          <SectionLabel>Your account</SectionLabel>
          <Card style={styles.list}>
            <Row title="Personal details" detail="Name, email and age" onPress={() => show("details")} />
            <Row title="Health profile" detail="Conditions and BMI" onPress={() => show("health")} />
            <Row title="Plan and payments" detail={profile.planName || "No programme yet"} last onPress={() => show("plan")} />
          </Card>
          <SectionLabel>Settings and help</SectionLabel>
          <Card style={styles.list}>
            <Row title="Reminders" detail={remindersLine(profile)} onPress={() => show("notify")} />
            <Row title="Privacy and security" detail="Consents and your data" onPress={() => show("privacy")} />
            <Row title="Help and support" detail="FAQs, emergency" last onPress={() => show("help")} />
          </Card>
        </>
      )}

      <SectionLabel>This app</SectionLabel>
      <Card style={styles.list}>
        <AppLockRow />
        <Row title="Privacy notice" onPress={() => WebBrowser.openBrowserAsync(`${SITE}/privacy/`)} accessibilityHint="Opens in the browser" />
        <Row title="Terms" last onPress={() => WebBrowser.openBrowserAsync(`${SITE}/terms/`)} accessibilityHint="Opens in the browser" />
      </Card>

      <View style={styles.foot}>
        <Button kind="ghost" label="Sign out" onPress={() => setAsking(true)} />
        <Button kind="quiet" label="Delete account" onPress={() => router.push("/account/delete")} accessibilityHint="Explains what is deleted and asks you to confirm" />
        <Text variant="small" tone="ink3" style={styles.center}>{version}</Text>
      </View>

      {/* a bottom sheet, so both choices are always on screen (an inline card opened below the tab bar) */}
      <Sheet open={asking} onClose={() => !leaving && setAsking(false)} title="Sign out of inrange on this device?">
        <Text variant="body">Your care plan stays as it is. You sign in again with your mobile number and a code.</Text>
        <Button kind="danger" label={leaving ? "Signing out" : "Sign out"} busy={leaving} onPress={signOut} testID="confirm-sign-out" />
        <Button kind="ghost" label="Stay signed in" disabled={leaving} onPress={() => setAsking(false)} />
      </Sheet>

      <Sheet open={open} onClose={close} title={TITLES[panel]}>
        {profile && open ? (
          <>
            {panel === "details" ? <PersonalDetails profile={profile} onSaved={savedAndClose} /> : null}
            {panel === "health" ? <HealthProfile profile={profile} onSaved={savedAndClose} /> : null}
            {panel === "plan" ? (
              <SheetBody>
                {active ? (
                  <Facts items={[{ label: "Programme", value: profile.planName || "Your programme" }, { label: "Status", value: profile.planStatus }]} />
                ) : (
                  <>
                    <Text variant="bodyStrong">{profile.planName || "No programme yet"}</Text>
                    <Text variant="body">After your first consultation, your doctor may suggest a programme. You see the itemised price before you pay anything.</Text>
                    <Text variant="small" tone="ink3">Medicine, only if your doctor prescribes it. Not everyone is prescribed medication.</Text>
                  </>
                )}
                <Button kind="ghost" label={active ? "Plan and payments" : "See the plans"} onPress={() => go("/plans")} />
              </SheetBody>
            ) : null}
            {panel === "notify" ? <Reminders profile={profile} onSaved={saved} /> : null}
            {panel === "privacy" ? <Privacy profile={profile} onSaved={saved} /> : null}
            {panel === "help" ? <Help onGo={go} /> : null}
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { paddingVertical: 4 },
  flex: { flex: 1 },
  pair: { flexDirection: "row", gap: space.md },
  unitRow: { flexDirection: "row", alignItems: "center", gap: space.md },
  sos: { gap: space.sm, padding: space.lg, borderRadius: 14, backgroundColor: color.bg },
  answer: { paddingBottom: space.sm },
  message: { minHeight: 110, paddingTop: space.md, textAlignVertical: "top" },
  foot: { gap: space.sm, marginTop: space.xl },
  center: { textAlign: "center" },
  lockNote: { paddingBottom: space.sm },
});
