import { usePreventScreenCapture } from "expo-screen-capture";
import { router, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { loadCareTeamDoctors, type CareTeamDoctor } from "@/app/patient-dashboard/components/careTeamDoctors";
import { DELIVERY_STEPS, deliveryLine, deliveryStepIndex, isMoving, reachedAt, stepDates } from "@/app/patient-dashboard/care/components/deliveryStatus";
import formalDoctorName from "@/app/patient-dashboard/care/components/formalDoctorName";
import { useNow } from "@/hooks/useNow";
import { isUpcomingConsultation, visitDay } from "@/lib/consultations/consultationTime";
import { clockTime, relativeDayName, shortDate, toApiDate } from "@/lib/format/dateTime";
import { formatRupees } from "@/lib/format/money";
import { errorMessage } from "@/lib/http/apiClient";
import { getSessionUser } from "@/lib/session/authSession";
import { listMyAppointments } from "@/services/appointmentService";
import { getCoachPlans, getDoses, loadCarePlan, logDose, rateDelivery, updateDoseReminder } from "@/services/carePlanService";
import { getMyEligibility } from "@/services/eligibilityService";
import { getSubscriptionStatus, listPlans } from "@/services/subscriptionService";
import type { DoseEvent, Doses, DoseSchedule, MedicineOrder, Prescription } from "@/types/carePlan";
import type { SubscriptionPlan } from "@/types/subscription";
import { Button, Card, Chip, Facts, Field, Notice, Row, Screen, Sheet, SheetBody, Skeleton, Steps, SwitchRow, Text, color, space, useLoad } from "@m/kit";
import { openStoredFile } from "@m/lib/openFile";

type Programme = { active: boolean; plan: SubscriptionPlan | null };

/** The signed-in patient's active plan, if any (web: CareView loadProgramme). */
async function loadProgramme(): Promise<Programme> {
  const userId = getSessionUser()?.userId;
  if (!userId) return { active: false, plan: null };
  const status = await getSubscriptionStatus(userId);
  if (!status.hasActivePlan) return { active: false, plan: null };
  const plans = await listPlans();
  return { active: true, plan: plans.find((plan) => plan.id === status.planId) ?? null };
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const LONG_DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const REASONS = [
  { code: "UNWELL", label: "Not feeling well" },
  { code: "FORGOT", label: "Forgot" },
  { code: "SIDE_EFFECTS", label: "Side effects" },
  { code: "OTHER", label: "Something else" },
] as const;
const DONE_WORDS = { TAKEN: "Taken", TAKEN_LATE: "Taken late", SKIPPED: "Skipped", MISSED: "Missed" } as const;
// every half hour from 6 am to 11 pm
const TIMES = Array.from({ length: 35 }, (_, i) => `${String(6 + Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);
const clockOf = (hhmm: string) => clockTime(new Date(`2026-01-01T${hhmm}:00+05:30`));
const dueLine = (iso: string) => {
  const day = relativeDayName(iso);
  return `${day === "Today" || day === "Tomorrow" ? day : `${day} ${shortDate(iso)}`}, ${clockTime(new Date(iso))}`;
};
function rhythm(s: DoseSchedule) {
  const times = s.times.map(clockOf).join(" and ");
  if (s.cadence === "WEEKLY") return `Every ${s.weekday ? LONG_DAYS[s.weekday - 1] : "week"} at ${times}`;
  return `Every day at ${times}`;
}
const dayYear = (iso: string) => `${shortDate(iso)} ${new Date(iso).getFullYear()}`;
const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** The dose reminder's day, time and pause (web: DosesCard ReminderSheet). Starts from the saved values each time it opens. */
function ReminderForm({ schedule, onDone }: { schedule: DoseSchedule; onDone: () => void }) {
  const [weekday, setWeekday] = useState(schedule.weekday ?? 1);
  const [time, setTime] = useState(schedule.times[0] ?? "09:00");
  const [paused, setPaused] = useState(schedule.paused);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const save = async () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      await updateDoseReminder(schedule.id, { ...(schedule.cadence === "WEEKLY" ? { weekday } : {}), time, paused });
      onDone();
    } catch (caught) {
      setProblem(errorMessage(caught, "That was not saved. Try again."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <SheetBody>
      <Text variant="small" tone="ink3">{schedule.medicine}. Your doctor sets the dose; this only moves the reminder.</Text>
      {schedule.cadence === "WEEKLY" ? (
        <View style={styles.group}>
          <Text variant="smallStrong" tone="ink">Day</Text>
          <View style={styles.wrap} accessibilityLabel="Day of the week">
            {WEEKDAYS.map((d, i) => (
              <Chip key={d} label={d} accessibilityLabel={LONG_DAYS[i]} selected={weekday === i + 1} onPress={() => setWeekday(i + 1)} />
            ))}
          </View>
        </View>
      ) : null}
      <View style={styles.group}>
        <Text variant="smallStrong" tone="ink">{schedule.cadence === "TWICE_DAILY" ? "Morning time (the evening one is 12 hours on)" : "Time"}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} accessibilityLabel="Time">
          {TIMES.map((t) => (
            <Chip key={t} label={clockOf(t)} selected={time === t} onPress={() => setTime(t)} />
          ))}
        </ScrollView>
      </View>
      <SwitchRow title="Pause reminders for now" value={paused} onChange={setPaused} last />
      {problem ? <Notice tone="error" title={problem} /> : null}
      <Button label={busy ? "Saving" : "Save"} busy={busy} onPress={save} />
    </SheetBody>
  );
}

/** "Your doses" (web: DosesCard): the dose due now (Taken, or Skip with a reason), else the next one, the reminders and the last few. */
function DosesCard({ doses, now, onChanged }: { doses: Doses; now: number; onChanged: () => void }) {
  const [skipping, setSkipping] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [editing, setEditing] = useState<DoseSchedule | null>(null);
  const live = doses.schedules.filter((s) => !s.endsOn || s.endsOn >= toApiDate(new Date(now)));
  if (!live.length) return null;
  const dueNow =
    doses.events
      .filter((e) => e.status === "DUE" && new Date(e.dueAt).getTime() <= now + 3600_000 && new Date(e.dueAt).getTime() > now - 86400_000)
      .sort((a, b) => a.dueAt.localeCompare(b.dueAt))[0] ?? null;
  const upcoming = doses.events.filter((e) => e.status === "DUE" && new Date(e.dueAt).getTime() > now + 3600_000).sort((a, b) => a.dueAt.localeCompare(b.dueAt))[0] ?? null;
  const recent = doses.events.filter((e) => e.status !== "DUE").slice(0, 4);

  const log = async (event: DoseEvent, status: "TAKEN" | "SKIPPED", reason?: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const { message } = await logDose(event.id, status, reason);
      setSaid(message);
      setSkipping(false);
      onChanged();
    } catch (caught) {
      setSaid(errorMessage(caught, "That was not saved. Try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Text variant="cardTitle" accessibilityRole="header">Your doses</Text>
      {dueNow ? (
        <View style={styles.group}>
          <Text variant="bodyStrong">{dueNow.medicine}</Text>
          <Text variant="small">Due {dueLine(dueNow.dueAt).replace(/^Today, /, "today, ")}</Text>
          {!skipping ? (
            <>
              <Button label="Taken" busy={busy} onPress={() => log(dueNow, "TAKEN")} />
              <Button kind="ghost" label="Skip this one" disabled={busy} onPress={() => setSkipping(true)} />
            </>
          ) : (
            <View style={styles.group} accessibilityLabel="Why skip it">
              <Text variant="body">What got in the way?</Text>
              <View style={styles.wrap}>
                {REASONS.map((r) => (
                  <Chip key={r.code} label={r.label} disabled={busy} onPress={() => log(dueNow, "SKIPPED", r.code)} />
                ))}
              </View>
            </View>
          )}
        </View>
      ) : upcoming ? (
        <Text variant="body">Next dose: {dueLine(upcoming.dueAt)}</Text>
      ) : null}
      {said ? <Text variant="small" accessibilityLiveRegion="polite">{said}</Text> : null}
      <View>
        {live.map((s, i) => (
          <Row key={s.id} title={s.medicine} detail={s.paused ? "Reminders paused" : rhythm(s)} value="Change" last={i === live.length - 1} onPress={() => setEditing(s)} />
        ))}
      </View>
      {recent.length > 0 ? (
        <Text variant="small" tone="ink3">{`${recent.map((e) => `${DONE_WORDS[e.status as keyof typeof DONE_WORDS]} ${shortDate(e.dueAt)}`).join(". ")}.`}</Text>
      ) : null}
      <Sheet open={editing !== null} onClose={() => setEditing(null)} title="Dose reminder">
        {editing ? (
          <ReminderForm
            key={editing.id}
            schedule={editing}
            onDone={() => {
              setEditing(null);
              onChanged();
            }}
          />
        ) : null}
      </Sheet>
    </Card>
  );
}

/** One delivery in full (web: DeliverySheet), with "Did it arrive as it should?" once delivered. */
function DeliveryDetails({ order, onRated }: { order: MedicineOrder; onRated: () => void }) {
  const [asking, setAsking] = useState<"choose" | "issue" | "done">(order.canGiveFeedback ? "choose" : "done");
  const [note, setNote] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const onTheWay = order.status === "DISPATCHED" || order.status === "OUT_FOR_DELIVERY";
  const dates = stepDates(order);

  const rate = async (rating: "GOOD" | "ISSUE") => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const { message } = await rateDelivery(order.id, rating, note.trim() || undefined);
      setAnswer(message);
      setAsking("done");
      onRated();
    } catch (caught) {
      setProblem(errorMessage(caught, "That was not sent. Try again."));
    } finally {
      setBusy(false);
    }
  };

  const status = (() => {
    if (order.status === "CANCELLED")
      return `Cancelled${order.cancelReason ? `: ${order.cancelReason.replace(/\.$/, "")}` : ""}. ${order.refundedPaise ? "Your payment is on its way back to how you paid, in 5 to 7 working days." : ""}`.trim();
    if (order.status === "DELIVERED") return `Delivered ${shortDate(order.deliveredAt ?? reachedAt(order, "DELIVERED") ?? order.placedAt)} from inrange's pharmacy.`;
    if (order.status === "OUT_FOR_DELIVERY") return "Out for delivery today. Keep your phone close for the courier.";
    if (order.status === "DISPATCHED") {
      const sent = order.dispatchedAt ?? reachedAt(order, "DISPATCHED") ?? order.placedAt;
      return `From inrange's pharmacy. Handed to ${order.courier ?? "the courier"} ${shortDate(sent)}${order.expectedAt ? `, due ${shortDate(order.expectedAt)}` : ""}.`;
    }
    const lastNote = order.history.at(-1)?.note;
    return lastNote ? `From inrange's pharmacy. ${lastNote.replace(/\.$/, "")}.` : "From inrange's pharmacy.";
  })();

  return (
    <SheetBody>
      <Text variant="body">{status}</Text>
      {order.status !== "CANCELLED" ? (
        <Steps label="Delivery status" steps={DELIVERY_STEPS.map((label, i) => ({ label, when: dates[i] ? shortDate(dates[i]!) : null }))} current={deliveryStepIndex(order)} />
      ) : null}
      <Text variant="label">In this delivery</Text>
      <View>
        {order.items.map((item, i) => (
          <Row key={item.name} title={item.name} value={item.quantity} last={i === order.items.length - 1} />
        ))}
      </View>
      {order.orderNumber || order.trackingNo || order.runOutOn ? (
        <Facts
          items={[
            ...(order.orderNumber ? [{ label: "Order", value: order.orderNumber }] : []),
            ...(order.trackingNo ? [{ label: "Tracking number", value: order.trackingNo }] : []),
            ...(order.status === "DELIVERED" && order.runOutOn ? [{ label: "Lasts until about", value: shortDate(order.runOutOn) }] : []),
          ]}
        />
      ) : null}
      {onTheWay && order.trackingUrl ? <Button label={`Track with ${order.courier ?? "the courier"}`} onPress={() => WebBrowser.openBrowserAsync(order.trackingUrl!)} /> : null}
      {order.status === "DELIVERED" && asking !== "done" ? (
        <View style={styles.group}>
          <Text variant="label">Did it arrive as it should?</Text>
          {asking === "choose" ? (
            <>
              <Button kind="ghost" label="All good" busy={busy} onPress={() => rate("GOOD")} />
              <Button kind="ghost" label="Something is wrong" disabled={busy} onPress={() => setAsking("issue")} />
            </>
          ) : (
            <>
              <Field label="What happened?" value={note} maxLength={1000} multiline onChangeText={setNote} placeholder="A broken seal, something missing, a damaged pack" style={styles.note} />
              <Button label={busy ? "Sending" : "Tell the care team"} busy={busy} onPress={() => rate("ISSUE")} />
            </>
          )}
          {problem ? <Notice tone="error" title={problem} /> : null}
        </View>
      ) : null}
      {answer ? <Notice tone="ok" title={answer} /> : null}
      {order.status !== "CANCELLED" ? <Text variant="small" tone="ink3">Scan the QR seal on each pack to check it is genuine.</Text> : null}
    </SheetBody>
  );
}

/** The signed prescription (web: PrescriptionSheet): one row per medicine, how and why, and the signed PDF. */
function PrescriptionDetails({ prescription }: { prescription: Prescription }) {
  const [opening, setOpening] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const open = async () => {
    if (!prescription.pdf || opening) return;
    setOpening(true);
    setProblem(null);
    try {
      await openStoredFile(prescription.pdf, `inrange-prescription-${prescription.signedAt.slice(0, 10)}`, "Your prescription");
    } catch (caught) {
      setProblem(errorMessage(caught, "The file could not be opened."));
    } finally {
      setOpening(false);
    }
  };
  return (
    <SheetBody>
      <Text variant="small" tone="ink3">
        Signed by {formalDoctorName(prescription.doctorName)}, {dayYear(prescription.signedAt)}
        {prescription.version > 1 ? ", updated after your follow-up" : ""}.
      </Text>
      <Text variant="label">{`${prescription.items.length} ${prescription.items.length === 1 ? "medicine" : "medicines"}`}</Text>
      {prescription.items.map((item) => (
        <View key={item.medicineName} style={styles.medicine}>
          <Text variant="bodyStrong">{`${item.medicineName} ${item.strength}`}</Text>
          <Text variant="small">{`${capitalise(item.dose)}, ${lowerFirst(item.frequency)}`}</Text>
          {item.genericName ? <Text variant="small" tone="ink3">{item.genericName}</Text> : null}
          <Text variant="small">{`How: ${item.route}. ${item.instructions}`}</Text>
          <Text variant="small">{`Why: ${item.reason}`}</Text>
        </View>
      ))}
      {prescription.pdf ? <Button kind="ghost" label={opening ? "Opening" : "Open the signed PDF"} busy={opening} onPress={open} /> : null}
      {problem ? <Notice tone="error" title={problem} /> : null}
      <Text variant="small" tone="ink3">
        {prescription.doctorName}, {prescription.doctorQualification}. Registration: {prescription.doctorRegistrationNo}.
      </Text>
    </SheetBody>
  );
}

/**
 * Your care (web: patient-dashboard/care CareView and its cards): the care team, the programme with the
 * current medicine, cart and latest delivery, the doses, the coaches' plans, blood tests and the next
 * consultation. A WhatsApp link lands here with ?rx= (opens the prescription) or ?order= (that delivery).
 * Screenshots are blocked (it names medicines and doses).
 */
export default function Care() {
  usePreventScreenCapture();
  const params = useLocalSearchParams<{ rx?: string; order?: string }>();
  const now = useNow();
  const appointments = useLoad(listMyAppointments);
  const programme = useLoad(loadProgramme);
  const carePlan = useLoad(loadCarePlan);
  const team = useLoad(loadCareTeamDoctors);
  const eligibility = useLoad(getMyEligibility);
  const doses = useLoad(getDoses);
  const coachPlans = useLoad(getCoachPlans);
  const [doctor, setDoctor] = useState<CareTeamDoctor | null>(null);
  const [sheet, setSheet] = useState<"rx" | "delivery" | null>(null);
  const [orderId, setOrderId] = useState<string | null>(null);
  const linkOpened = useRef(false);

  const all = appointments.data ?? [];
  const doctors = team.data ?? [];
  const next = all.find((a) => isUpcomingConsultation(a, now)) ?? null;
  const hasTeam = doctors.length > 0;
  const prescription = carePlan.data?.prescription ?? null;
  const orders = carePlan.data?.orders ?? [];
  const order = orders.find((o) => o.id === orderId) ?? orders.find(isMoving) ?? orders[0] ?? null;
  const medicine = prescription?.items[0] ?? null;
  const cart = carePlan.data?.cart.cart ?? null;
  const moving = !!order && isMoving(order);

  useEffect(() => {
    if (linkOpened.current || !carePlan.data) return;
    linkOpened.current = true;
    if (params.rx && carePlan.data.prescription) setSheet("rx");
    else if (params.order && carePlan.data.orders.some((o) => o.id === params.order)) {
      setOrderId(params.order);
      setSheet("delivery");
    }
  }, [carePlan.data, params.rx, params.order]);

  const refresh = () => Promise.all([appointments.reload(), programme.reload(), carePlan.reload(), team.reload(), eligibility.reload(), doses.reload(), coachPlans.reload()]);
  const closeSheet = () => {
    setSheet(null);
    setOrderId(null);
  };

  const nextRow = (
    <Row
      title={next ? `${visitDay(next.startsAt)}, ${clockTime(new Date(next.startsAt))}` : "Appointments"}
      detail={next ? `Consultation, ${formalDoctorName(next.doctorName)}` : "Nothing booked yet"}
      last
      onPress={() => router.push("/appointments")}
    />
  );
  const booked = doctor ? (all.find((a) => isUpcomingConsultation(a, now) && (a.doctorId ?? a.doctorName) === (doctor.doctorId ?? doctor.name)) ?? null) : null;

  return (
    <Screen title="Your care" onRefresh={refresh}>
      {(appointments.loading || team.loading) && !(appointments.data && team.data) ? (
        <>
          <Skeleton height={168} />
          <Skeleton height={212} />
          <Skeleton height={168} />
        </>
      ) : null}
      {appointments.error ? <Notice tone="error" title="Your appointments did not load." body={appointments.error} action="Try again" onAction={appointments.reload} /> : null}
      {team.error ? <Notice tone="error" title="Your care team did not load." body={team.error} action="Try again" onAction={team.reload} /> : null}

      {appointments.data && team.data ? (
        <>
          {hasTeam ? (
            <Card style={styles.list}>
              <Text variant="cardTitle" accessibilityRole="header" style={styles.listHead}>Your care team</Text>
              {doctors.map((d) => (
                <Row key={d.doctorId ?? d.name} title={d.name} detail={d.specialization || "Your doctor"} onPress={() => setDoctor(d)} />
              ))}
              {nextRow}
            </Card>
          ) : (
            <Card>
              <Text variant="cardTitle" accessibilityRole="header">Appointments</Text>
              <Text variant="body">Nothing booked yet.</Text>
              <Button label="Book a consultation" onPress={() => router.push("/appointments/book")} />
            </Card>
          )}

          <Card>
            <Text variant="cardTitle" accessibilityRole="header">Your programme</Text>
            {programme.data?.active ? (
              <Text variant="bodyStrong">{programme.data.plan?.name ?? "Your plan is active"}</Text>
            ) : programme.data ? (
              <>
                <Text variant="body">Not on a programme yet. Plans shows the one your doctor suggests, and a dietitian joins you once it starts.</Text>
                <Button kind="ghost" label="See plans" onPress={() => router.push("/plans")} />
              </>
            ) : !programme.error ? (
              <Skeleton height={24} />
            ) : null}
            {medicine ? (
              <Row title={`${medicine.medicineName} ${medicine.strength}`} value="Full prescription" last onPress={() => setSheet("rx")} />
            ) : null}
            {cart && cart.totalPaise > 0 ? (
              <Row
                title={cart.kind === "REFILL" ? "Your next supply is ready to order" : "Medicines ready to order"}
                value={formatRupees(cart.totalPaise / 100)}
                last
                onPress={() => router.push("/care/cart")}
              />
            ) : null}
            {order ? (
              <>
                <Row
                  title={moving ? "Next delivery" : "Last delivery"}
                  detail={`${deliveryLine(order)}${order.status === "DELIVERED" && order.runOutOn ? `. Lasts until about ${shortDate(order.runOutOn)}` : ""}${order.canGiveFeedback ? ". Tell us how it arrived" : ""}`}
                  last
                  onPress={() => setSheet("delivery")}
                />
                {moving ? <Steps label={`Next delivery: ${deliveryLine(order)}`} steps={DELIVERY_STEPS.map((label) => ({ label }))} current={deliveryStepIndex(order)} /> : null}
              </>
            ) : null}
            {carePlan.data && !carePlan.data.available ? (
              <Text variant="small" tone="ink3">Your prescription and medicine deliveries will show here. This is not available in the app yet.</Text>
            ) : null}
            {programme.error || carePlan.error ? (
              <Notice
                tone="error"
                title="Part of your programme did not load."
                body={programme.error ?? carePlan.error ?? undefined}
                action="Try again"
                onAction={() => {
                  programme.reload();
                  carePlan.reload();
                }}
              />
            ) : null}
          </Card>

          {doses.data && doses.data.schedules.length > 0 ? <DosesCard doses={doses.data} now={now} onChanged={doses.reload} /> : null}

          {coachPlans.data && (coachPlans.data.diet || coachPlans.data.fitness) ? (
            <Card>
              <Text variant="cardTitle" accessibilityRole="header">From your coach</Text>
              {[
                { title: "Your diet chart", plan: coachPlans.data.diet },
                { title: "Your exercise plan", plan: coachPlans.data.fitness },
              ]
                .filter((part) => part.plan)
                .map(({ title, plan }) => (
                  <View key={title} style={styles.group}>
                    <Text variant="bodyStrong">{title}</Text>
                    <Text variant="small" tone="ink3">{`${plan!.by}, ${shortDate(plan!.at)}`}</Text>
                    <Text variant="body">{plan!.text}</Text>
                  </View>
                ))}
            </Card>
          ) : null}

          <Card style={styles.list}>
            <View style={styles.headRow}>
              <Text variant="cardTitle" accessibilityRole="header" style={styles.flex}>Blood tests</Text>
              {hasTeam ? <Button kind="quiet" full={false} label="Book a test" onPress={() => router.push("/lab-tests/book")} /> : null}
            </View>
            {hasTeam || eligibility.data?.path ? (
              <>
                <Row title="Home blood tests" detail="Booked tests and where they are" onPress={() => router.push("/lab-tests")} />
                <Row title="Reports" detail="Your results and the reports you shared" last onPress={() => router.push("/reports")} />
                <Text variant="small" tone="ink3" style={styles.listFoot}>Your doctor orders the tests you need, and our partner lab collects the sample at home.</Text>
              </>
            ) : !eligibility.data && !eligibility.error ? (
              <Skeleton height={24} />
            ) : (
              <View style={styles.group}>
                <Text variant="body">Share a recent report, or book a home test. Your doctor reads it before your consultation.</Text>
                <Button kind="ghost" label="Share a report" onPress={() => router.push("/reports/upload")} />
                <Button kind="ghost" label="Book a home test" onPress={() => router.push("/lab-tests/book")} />
              </View>
            )}
          </Card>
        </>
      ) : null}

      <Sheet open={!!doctor} onClose={() => setDoctor(null)} title={doctor?.name ?? ""}>
        {doctor ? (
          <SheetBody>
            <Text variant="label">Your doctor</Text>
            {doctor.profile?.qualifications ? <Text variant="bodyStrong">{doctor.profile.qualifications}</Text> : null}
            {doctor.specialization || doctor.profile?.specialization ? <Text variant="body">{doctor.specialization || doctor.profile?.specialization}</Text> : null}
            {doctor.profile?.about ? <Text variant="body">{doctor.profile.about}</Text> : null}
            {doctor.profile?.experience || (doctor.profile?.languages ?? []).length > 0 ? (
              <Facts
                items={[
                  ...(doctor.profile?.experience ? [{ label: "Experience", value: String(doctor.profile.experience) }] : []),
                  ...((doctor.profile?.languages ?? []).length > 0 ? [{ label: "Speaks", value: (doctor.profile?.languages ?? []).join(", ") }] : []),
                ]}
              />
            ) : null}
            {doctor.doctorId ? (
              <Button
                label={`Message ${formalDoctorName(doctor.name)}`}
                onPress={() => {
                  const id = doctor.doctorId!;
                  setDoctor(null);
                  router.push(`/messages/${encodeURIComponent(id)}`);
                }}
              />
            ) : null}
            <Button
              kind="ghost"
              label={booked ? `Booked ${visitDay(booked.startsAt)}, ${clockTime(new Date(booked.startsAt))}` : "Book a consultation"}
              onPress={() => {
                setDoctor(null);
                router.push(booked ? "/appointments" : "/appointments/book");
              }}
            />
          </SheetBody>
        ) : null}
      </Sheet>
      <Sheet open={sheet === "rx" && !!prescription} onClose={closeSheet} title="Your prescription">
        {sheet === "rx" && prescription ? <PrescriptionDetails prescription={prescription} /> : null}
      </Sheet>
      <Sheet open={sheet === "delivery" && !!order} onClose={closeSheet} title={order && !isMoving(order) ? "Last delivery" : "Next delivery"}>
        {sheet === "delivery" && order ? <DeliveryDetails key={order.id} order={order} onRated={carePlan.reload} /> : null}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: space.sm },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  row: { gap: space.sm, paddingVertical: 2 },
  list: { paddingVertical: space.md },
  listHead: { paddingTop: space.sm },
  listFoot: { paddingTop: space.sm },
  headRow: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingTop: space.xs },
  flex: { flex: 1 },
  medicine: { gap: 2, paddingVertical: space.sm, borderTopWidth: StyleSheet.hairlineWidth * 2, borderTopColor: color.hairCard },
  note: { minHeight: 96, paddingTop: space.md, textAlignVertical: "top" },
});
