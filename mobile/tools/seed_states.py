"""Seeds the LOCAL inrange API with one test patient per Home state (GET /api/patient/next-step), so the Android
app can be walked state by state on an emulator. Each patient gets there the way the product does: onboarding,
the address, the care-package payment, the lab booking and its (mock) lab events, the admin's review, the booking,
the doctor's prescription with its PDF, the cart, the payment and the pharmacy's moves are all API calls. SQL is
used only for what the journeys also do with SQL: moving a consultation's time (into the past, or to five minutes
from now), ending the doctor's call at that time, and moving time on (an older delivery, an older prescription).

Local only. It runs supabase/tests/cleanup_test_patients.sql first (every 98000... test user goes), so it can be
run again on the same database as well as on a fresh one.

  cd /Users/arhaangupta/inrange-delete
  WORK=<dir> sh supabase/tests/local/run.sh --serve           # Postgres 17 :54329, storage stub :54330, API :8000
  PSQL_URL=postgres://postgres@127.0.0.1:54329/inrange PATH=/opt/homebrew/opt/postgresql@17/bin:$PATH \
    python3 -u /Users/arhaangupta/inrange-app/mobile/tools/seed_states.py

Every patient signs in with OTP 123456. Writes seeded_states.json beside this file.
Time-bound states: CALL_OPEN lasts until 60 minutes after its 30-minute slot ends (about 95 minutes from the run),
DELIVERED for 2 days, LAB_UNPAID's hold is stretched to 7 days. Re-run the script to refresh them.
"""
import json, os, subprocess, sys, time, uuid, urllib.error, urllib.request
from datetime import datetime, timedelta, timezone

TESTS = os.environ.get("INRANGE_TESTS", "/Users/arhaangupta/inrange-delete/supabase/tests")
os.environ.setdefault("PSQL_URL", "postgres://postgres@127.0.0.1:54329/inrange")
sys.path.insert(0, TESTS)
import medicine_flow_journey as mf  # noqa: E402
from medicine_flow_journey import call, sql, one  # noqa: E402

BASE, PSQL, OTP = mf.BASE, mf.PSQL, mf.OTP
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "seeded_states.json")
IST = timezone(timedelta(hours=5, minutes=30))
DOCTOR_MOBILE = "9000000001"
ADMIN_MOBILE = "9800019901"
CARE_PACKAGE = "LAB_AND_CONSULT"


class SeedError(Exception):
    pass


def need(cond, what, detail=None):
    if not cond:
        raise SeedError(f"{what}: {json.dumps(detail, default=str)[:600]}" if detail is not None else what)


def ok_call(what, method, path, token=None, body=None, codes=(200, 201)):
    s, b = call(method, path, token, body)
    need(s in codes, f"{what} ({method} {path} -> {s})", b)
    return b.get("data") if isinstance(b, dict) else b


def day(n):
    return (datetime.now(IST).date() + timedelta(days=n)).isoformat()


# ---------------------------------------------------------------- sign-in, onboarding, profile

def login(mobile):
    s, b = call("POST", "/api/auth/send-otp", body={"mobile": mobile})
    if s == 429:
        time.sleep(31)
        s, b = call("POST", "/api/auth/send-otp", body={"mobile": mobile})
    need(s == 200, f"send-otp {mobile} -> {s}", b)
    s, b = call("POST", "/api/auth/verify-otp", body={"mobile": mobile, "otp": OTP})
    need(s == 200 and b["data"].get("accessToken"), f"verify-otp {mobile} -> {s}", b)
    return b["data"]["accessToken"], int(b["data"]["user"]["id"]), b["data"]


def onboard(token, p):
    cfg = ok_call("onboarding config", "GET", "/api/onboarding/config", token)
    email = f"{p['first']}.{p['last']}@example.com".lower()
    conditions = [{"code": c} for c in p["conditions"]]
    steps = [
        {"step": 1, "fullName": p["name"], "firstName": p["first"], "lastName": p["last"], "email": email},
        {"step": 2, "gender": p["gender"]}, {"step": 3, "ageYears": p["age"]}, {"step": 4, "heightCm": p["height"]},
        {"step": 5, "weightKg": p["weight"]}, {"step": 6, "weightLossExperience": ["SELF_DIET"]},
        {"step": 7, "noConditions": not conditions, "conditions": conditions},
        {"step": 8, "consents": [{"type": t, "version": cfg["consentVersion"], "accepted": True}
                                 for t in ["TERMS", "PRIVACY", "HEALTH_DATA", "TELECONSULT"]]},
    ]
    for body in steps:
        ok_call(f"onboarding step {body['step']}", "PATCH", "/api/onboarding/step", token, body)
    ok_call("onboarding complete", "POST", "/api/onboarding/complete", token, {
        "fullName": p["name"], "email": email, "gender": p["gender"], "ageYears": p["age"],
        "heightCm": p["height"], "weightKg": p["weight"]})


def add_address(token, p):
    data = ok_call("address", "POST", "/api/address/add", token, {
        "addressLine": f"{p['house']}, DLF Phase 2, Sector 25", "landmark": "Near Cyber Hub", "city": "Gurugram",
        "state": "Haryana", "pincode": "122002", "latitude": 28.4890, "longitude": 77.0890, "isPrimary": True})
    return int(data["addressId"])


def weights(token, pid, readings):
    """Weight readings through the tracker, then spread a week apart (time moved with SQL)."""
    ids = [ok_call("weight", "POST", "/api/trackers/weight", token, {"weightKg": w})["id"] for w in readings]
    n = len(ids)
    for i, wid in enumerate(ids):
        sql(f"update weight_logs set logged_at = now() - interval '{(n - i) * 7} days' where id = {wid} and user_id = {pid}")


def pdf_bytes(lines):
    """A small, valid one-page PDF (Helvetica text), like the API's own placeholder report."""
    esc = lambda s: s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    text = "\n".join(f"BT /F1 {16 if i == 0 else 11} Tf 56 {780 - i * 24} Td ({esc(l)}) Tj ET" for i, l in enumerate(lines))
    objects = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
               "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
               f"<< /Length {len(text)} >>\nstream\n{text}\nendstream", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
    out, offsets = "%PDF-1.4\n", []
    for i, o in enumerate(objects):
        offsets.append(len(out))
        out += f"{i + 1} 0 obj\n{o}\nendobj\n"
    xref = len(out)
    out += f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n" + "".join(f"{o:010d} 00000 n \n" for o in offsets)
    out += f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n"
    return out.encode()


def upload_report(token, p, purpose):
    """POST /api/reports as the app sends it (multipart): the patient's own blood test report."""
    boundary = uuid.uuid4().hex
    pdf = pdf_bytes(["Blood test report", f"Patient: {p['name']}", f"Collected: {day(-5)}",
                     "HbA1c 6.1 %   Fasting glucose 108 mg/dL   TSH 2.4 mIU/L", "Lipid profile: LDL 132 mg/dL",
                     "Uploaded by the patient for the eligibility review."])
    form = (f"--{boundary}\r\nContent-Disposition: form-data; name=\"purpose\"\r\n\r\n{purpose}\r\n"
            f"--{boundary}\r\nContent-Disposition: form-data; name=\"reportDate\"\r\n\r\n{day(-5)}\r\n"
            f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"blood-test.pdf\"\r\n"
            f"Content-Type: application/pdf\r\n\r\n").encode() + pdf + f"\r\n--{boundary}--\r\n".encode()
    req = urllib.request.Request(BASE + "/api/reports", data=form, method="POST", headers={
        "Authorization": f"Bearer {token}", "Accept": "application/json",
        "Content-Type": f"multipart/form-data; boundary={boundary}"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            s, b = r.status, json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e:
        s, b = e.code, json.loads(e.read() or b"null")
    need(s in (200, 201), f"report upload -> {s}", b)


# ---------------------------------------------------------------- blood tests and the review

def verify_payment(token, order, what):
    data = ok_call(f"{what} verify", "POST", "/api/payments/verify", token, {
        "orderId": order.get("orderId") or order.get("id"), "razorpayPaymentId": "pay_mock_" + uuid.uuid4().hex[:10],
        "razorpaySignature": "mock"})
    need(data["status"] == "PAID", f"{what} paid", data)


def pay_care_package(token):
    order = ok_call("care package order", "POST", "/api/payments/orders", token, {"purpose": "CARE_PACKAGE", "referenceId": CARE_PACKAGE})
    verify_payment(token, order, "care package")


def hold_lab(token, p, address_id):
    lab_code = one(f"select lab_package_code from care_packages where code = '{CARE_PACKAGE}'")
    date = day(1)
    slots = ok_call("lab slots", "GET", f"/api/labs/slots?date={date}&addressId={address_id}", token)
    slot = next((s for s in slots if s["available"] > 0 and s["startTime"] >= "07:00"), None) or next(s for s in slots if s["available"] > 0)
    b = ok_call("lab booking", "POST", "/api/labs/bookings", token, {
        "packageCode": lab_code, "carePackageCode": CARE_PACKAGE, "addressId": address_id, "collectionDate": date,
        "slotId": slot["slotId"], "patient": {"name": p["name"], "age": p["age"], "gender": p["gender"],
                                              "mobile": p["mobile"], "email": f"{p['first']}.{p['last']}@example.com".lower()}})
    return b["id"], b["status"]


def simulate(token, booking, event):
    ok_call(f"lab {event}", "POST", f"/api/labs/bookings/{booking}/simulate", token, {"event": event})


def review(ctx, pid, decision, note=None):
    ok_call(f"review {decision}", "POST", f"/api/admin/reviews/{pid}", ctx["admin"], {"decision": decision, "note": note})


def lab_to(ctx, token, pid, p, stage):
    """The blood test path as far as `stage`: pay the care package, book the collection on that credit, the lab's
    events (mock simulate, the same code the Redcliffe webhook runs), then the medical team's review."""
    address = add_address(token, p)
    pay_care_package(token)
    if stage == "PAID":
        return
    booking, status = hold_lab(token, p, address)
    need(status == "BOOKED", "lab booked on the paid credit", status)
    if stage == "BOOKED":
        return
    simulate(token, booking, "SAMPLE_COLLECTED")
    if stage == "COLLECTED":
        return
    simulate(token, booking, "REPORT_READY")
    if stage == "REPORT":
        return
    review(ctx, pid, "APPROVED")


# ---------------------------------------------------------------- consultations and prescriptions

def book_first(token, pid, ctx, start=2):
    """Books the first consultation with the seed doctor through PUT /schedule/book (the care-package payment covers it)."""
    for d in range(start, start + 7):
        date = day(d)
        ok_call("available slots", "GET", f"/api/schedule/available-slots?date={date}", token)
        slot = one(f"""select id from doctor_slots where doctor_id = {ctx['doctor_id']} and slot_date = '{date}' and status = 'Available'
                       and (slot_date + start_time) > (now() at time zone 'Asia/Kolkata') order by start_time limit 1""")
        if slot:
            data = ok_call("book consultation", "PUT", "/api/schedule/book", token,
                           {"slotId": int(slot), "consultationType": "Virtual", "reason": "Weight and blood sugar"})
            return int(data["appointmentId"])
    raise SeedError("no free slot for the seed doctor in the next week")


def move_appt(appt, date_sql, time_sql):
    """Moves a booked consultation to another time of the same doctor (time moved with SQL, as the journeys do)."""
    slot = one(f"""insert into doctor_slots (doctor_id, slot_date, start_time, end_time, status)
        select a.doctor_id, {date_sql}, t, case when t > '23:29'::time then '23:59'::time else t + interval '30 minutes' end, 'Booked'
        from appointments a, (select ({time_sql})::time(0) as t) x where a.id = {appt}
        on conflict (doctor_id, slot_date, start_time) do update set status = 'Booked', held_by = null, held_until = null returning id""")
    sql(f"""update doctor_slots set status = 'Available' where id = (select slot_id from appointments where id = {appt}) and id <> {slot};
            update appointments set slot_id = {slot} where id = {appt}""")


def end_call(ctx, appt):
    """The doctor ends the call (the product's route), then the call's times are set to the slot's own."""
    ok_call("doctor ends the call", "POST", f"/api/video/appointments/{appt}/end", ctx["doctor"])
    sql(f"""update appointments a set started_at = (s.slot_date + s.start_time) at time zone 'Asia/Kolkata' + interval '1 minute',
              ended_at = (s.slot_date + s.start_time) at time zone 'Asia/Kolkata' + interval '41 minutes'
            from doctor_slots s where s.id = a.slot_id and a.id = {appt}""")


def past_consult(ctx, token, pid, days_ago, at):
    appt = book_first(token, pid, ctx)
    move_appt(appt, f"(now() at time zone 'Asia/Kolkata')::date - {days_ago}", f"'{at}'")
    end_call(ctx, appt)
    return appt


def write_rx(ctx, appt):
    """The doctor writes, makes the PDF and sends the prescription from the consultation page (doctor portal v2)."""
    found = ok_call("medicine search", "GET", "/api/medicines/search?q=MOUNJARO%202.5", ctx["doctor"])
    # the first orderable match: the master list also carries a non-orderable "Inj. Mounjaro 2.5 mg", listed first
    pen = next((m for m in found["matches"] if m.get("orderable")), None)
    need(pen, "an orderable Mounjaro pen on the master list", found)
    lines = [{"key": "a", "medicineId": pen["id"], "name": pen["name"], "dose": "1 injection", "frequency": "WEEKLY",
              "durationValue": 1, "durationUnit": "MONTHS", "intake": ""}]
    ok_call("prescription draft", "PUT", f"/api/doctor/consultations/{appt}/prescription", ctx["doctor"], {
        "medicines": lines, "diagnosis": "Obesity, class 1. Prediabetes.", "patientHistory": "Weight gain since 2020.",
        "advice": "Walk 30 minutes a day. Protein with every meal.", "remarks": "Review in a month."})
    made = ok_call("prescription PDF", "POST", f"/api/doctor/consultations/{appt}/prescription/pdf", ctx["doctor"])
    need(made.get("pdf"), "PDF made", made)
    sent = ok_call("send prescription", "POST", f"/api/doctor/consultations/{appt}/prescription/send", ctx["doctor"])
    need(sent["status"] == "SENT", "prescription sent", sent)
    return int(made["id"])


def pay_cart(token, pid):
    try:
        cart, order = mf.pay(token, pid)
    except SystemExit:
        raise SeedError("medicine payment failed (see the FAIL line above)")
    return int(order)


def move_order(ctx, order, to, **extra):
    s, b = mf.move(ctx["admin"], order, to, **extra)
    need(s == 200, f"order {order} -> {to} ({s})", b)


def deliver(ctx, order, final="DELIVERED"):
    move_order(ctx, order, "PACKED")
    if final == "PACKED":
        return
    move_order(ctx, order, "DISPATCHED", courier="Delhivery", trackingUrl="https://www.delhivery.com/track/package/2911840022")
    if final == "DISPATCHED":
        return
    move_order(ctx, order, "OUT_FOR_DELIVERY")
    move_order(ctx, order, "DELIVERED")


def assign_plan(ctx, pid, months=3):
    plan = one(f"select id from plans where active and price_rupees > 0 order by abs(duration_months - {months}), duration_months limit 1")
    ok_call("admin puts them on a plan", "PUT", f"/api/admin/medicine/patients/{pid}/plan", ctx["admin"], {"planId": int(plan)})
    return int(plan)


# ---------------------------------------------------------------- one builder per state

def b_new(ctx, t, pid, p):
    pass  # signed in once, never onboarded


def b_empty(ctx, t, pid, p):
    onboard(t, p)


def b_blood_test_needed(ctx, t, pid, p):
    onboard(t, p)
    add_address(t, p)
    weights(t, pid, [p["weight"] + 0.6, p["weight"] + 0.2])


def b_book_blood_test(ctx, t, pid, p):
    onboard(t, p)
    lab_to(ctx, t, pid, p, "PAID")


def b_lab_unpaid(ctx, t, pid, p):
    onboard(t, p)
    address = add_address(t, p)
    booking, status = hold_lab(t, p, address)
    need(status == "PAYMENT_PENDING", "collection held, waiting for payment", status)
    # the hold lasts 30 minutes in the product; stretched to a week so the emulator test does not race it
    sql(f"update lab_bookings set hold_expires_at = now() + interval '7 days' where id = '{booking}' and user_id = {pid}")


def b_test_booked(ctx, t, pid, p):
    onboard(t, p)
    lab_to(ctx, t, pid, p, "BOOKED")


def b_waiting_for_report(ctx, t, pid, p):
    onboard(t, p)
    lab_to(ctx, t, pid, p, "COLLECTED")


def b_under_review(ctx, t, pid, p):
    onboard(t, p)
    lab_to(ctx, t, pid, p, "REPORT")


def b_not_approved(ctx, t, pid, p):
    onboard(t, p)
    lab_to(ctx, t, pid, p, "REPORT")
    review(ctx, pid, "NOT_APPROVED", "Your thyroid result needs a repeat test before a consultation. Our team will call you to arrange it.")


def b_book_consult_unpaid(ctx, t, pid, p):
    onboard(t, p)
    add_address(t, p)
    upload_report(t, p, "ELIGIBILITY")
    review(ctx, pid, "APPROVED")


def b_book_consult_paid(ctx, t, pid, p):
    onboard(t, p)
    lab_to(ctx, t, pid, p, "APPROVED")


def b_call_booked(ctx, t, pid, p):
    onboard(t, p)
    lab_to(ctx, t, pid, p, "APPROVED")
    book_first(t, pid, ctx, start=2)  # two days on, or the next day a doctor works (no slots on Sundays)


def b_call_open(ctx, t, pid, p):
    onboard(t, p)
    lab_to(ctx, t, pid, p, "APPROVED")
    appt = book_first(t, pid, ctx)
    soon = "date_trunc('minute', now() at time zone 'Asia/Kolkata') + interval '5 minutes'"
    move_appt(appt, f"({soon})::date", soon)
    j = ok_call("patient video link", "GET", f"/api/video/appointments/{appt}/join", t)
    need(j.get("role") == "patient" and j.get("joinLink"), "patient can join", j)


def b_after_call(ctx, t, pid, p):
    onboard(t, p)
    lab_to(ctx, t, pid, p, "APPROVED")
    past_consult(ctx, t, pid, 1, p["at"])


def consulted_with_rx(ctx, t, pid, p, days_ago=2):
    onboard(t, p)
    lab_to(ctx, t, pid, p, "APPROVED")
    appt = past_consult(ctx, t, pid, days_ago, p["at"])
    write_rx(ctx, appt)
    return appt


def b_payment_due_medicines(ctx, t, pid, p):
    consulted_with_rx(ctx, t, pid, p)


def b_payment_due_plan(ctx, t, pid, p):
    consulted_with_rx(ctx, t, pid, p)
    ok_call("bought elsewhere", "POST", "/api/care/cart/elsewhere", t)
    assign_plan(ctx, pid)


def b_payment_due_link(ctx, t, pid, p):
    consulted_with_rx(ctx, t, pid, p)
    ok_call("bought elsewhere", "POST", "/api/care/cart/elsewhere", t)
    plan = one("select id from plans where active and price_rupees > 0 order by abs(duration_months - 3) limit 1")
    ok_call("admin makes a plan payment link", "POST", f"/api/admin/medicine/patients/{pid}/payment-links", ctx["admin"],
            {"planId": int(plan), "discountPercent": 10, "note": "Agreed on the call"})


def b_prescription_sent(ctx, t, pid, p):
    consulted_with_rx(ctx, t, pid, p)
    ok_call("bought elsewhere", "POST", "/api/care/cart/elsewhere", t)


def b_on_the_way(ctx, t, pid, p):
    consulted_with_rx(ctx, t, pid, p, days_ago=3)
    deliver(ctx, pay_cart(t, pid), final="DISPATCHED")


def b_delivered(ctx, t, pid, p):
    consulted_with_rx(ctx, t, pid, p, days_ago=5)
    deliver(ctx, pay_cart(t, pid))


def b_in_care(ctx, t, pid, p):
    """A month into care: first consultation 35 days ago, prescription, plan and medicines paid in one bill and
    delivered, then time moved on (the prescription past its 30 days, the delivery past its 2)."""
    appt = consulted_with_rx(ctx, t, pid, p, days_ago=35)
    assign_plan(ctx, pid, months=6)
    order = pay_cart(t, pid)
    deliver(ctx, order)
    need(one(f"select count(*) from subscriptions where user_id = {pid} and status = 'Active'") == "1", "plan active after paying")
    start = f"(select (s.slot_date + s.start_time) at time zone 'Asia/Kolkata' from appointments a join doctor_slots s on s.id = a.slot_id where a.id = {appt})"
    sql(f"""update prescriptions set signed_at = {start} + interval '3 hours', sent_at = {start} + interval '3 hours'
              where patient_id = {pid} and status = 'SIGNED';
            update medicine_orders set placed_at = {start} + interval '1 day', delivered_at = {start} + interval '4 days'
              where id = {order} and patient_id = {pid};
            update subscriptions set starts_at = {start} + interval '1 day' where user_id = {pid} and status = 'Active';
            update lab_bookings set slot_date = slot_date - 40 where user_id = {pid};
            update reports set uploaded_at = uploaded_at - interval '38 days', report_date = report_date - 38 where user_id = {pid}""")
    weights(t, pid, [p["weight"], p["weight"] - 1.1, p["weight"] - 1.9, p["weight"] - 2.6])


# ---------------------------------------------------------------- the patients

def person(n, key, first, last, gender, age, height, weight, conditions, build, expect, label=None):
    return {"key": key, "mobile": f"98000100{n:02d}", "first": first, "last": last, "name": f"{first} {last}",
            "gender": gender, "age": age, "height": height, "weight": weight, "conditions": conditions,
            "house": f"H.No. {100 + n}", "at": f"07:{n:02d}", "build": build, "expect": expect, "label": label or expect["stage"]}


PATIENTS = [
    person(1, "NEW", "Kabir", "Malhotra", "Male", 38, 176, 96.4, [], b_new,
           {"stage": "BLOOD_TEST_NEEDED", "nextScreen": "ONBOARDING"}, "NEW (onboarding)"),
    person(2, "EMPTY", "Ishita", "Bansal", "Female", 33, 160, 78.2, [], b_empty, {"stage": "BLOOD_TEST_NEEDED"}, "EMPTY (BLOOD_TEST_NEEDED)"),
    person(3, "BLOOD_TEST_NEEDED", "Rohan", "Kapoor", "Male", 45, 172, 94.0, ["T2D"], b_blood_test_needed, {"stage": "BLOOD_TEST_NEEDED"}),
    person(4, "BOOK_BLOOD_TEST", "Meera", "Iyer", "Female", 41, 158, 82.5, [], b_book_blood_test, {"stage": "BOOK_BLOOD_TEST"}),
    person(5, "LAB_UNPAID", "Arjun", "Sethi", "Male", 36, 180, 101.3, [], b_lab_unpaid, {"stage": "LAB_UNPAID"}),
    person(6, "TEST_BOOKED", "Naina", "Chopra", "Female", 29, 163, 80.1, [], b_test_booked, {"stage": "TEST_BOOKED"}),
    person(7, "WAITING_FOR_REPORT", "Vikram", "Rao", "Male", 52, 170, 92.8, ["T2D"], b_waiting_for_report, {"stage": "WAITING_FOR_REPORT"}),
    person(8, "UNDER_REVIEW", "Ananya", "Desai", "Female", 39, 165, 86.0, [], b_under_review, {"stage": "UNDER_REVIEW"}),
    person(9, "NOT_APPROVED", "Siddharth", "Nair", "Male", 47, 174, 88.9, [], b_not_approved, {"stage": "NOT_APPROVED"}),
    person(10, "BOOK_CONSULTATION_UNPAID", "Pooja", "Agarwal", "Female", 35, 161, 79.4, [], b_book_consult_unpaid,
           {"stage": "BOOK_CONSULTATION", "paid": False}, "BOOK_CONSULTATION (unpaid)"),
    person(11, "BOOK_CONSULTATION_PAID", "Aditya", "Verma", "Male", 42, 178, 99.2, [], b_book_consult_paid,
           {"stage": "BOOK_CONSULTATION", "paid": True}, "BOOK_CONSULTATION (paid)"),
    person(12, "CALL_BOOKED", "Kavya", "Menon", "Female", 31, 159, 77.6, [], b_call_booked, {"stage": "CALL_BOOKED"}),
    person(13, "CALL_OPEN", "Rahul", "Khanna", "Male", 44, 175, 97.5, ["T2D"], b_call_open, {"stage": "CALL_OPEN"}),
    person(14, "AFTER_CALL", "Sneha", "Pillai", "Female", 37, 162, 84.3, [], b_after_call, {"stage": "AFTER_CALL"}),
    person(15, "PAYMENT_DUE_MEDICINES", "Karan", "Bhatia", "Male", 40, 177, 95.1, [], b_payment_due_medicines,
           {"stage": "PAYMENT_DUE", "payFor": "MEDICINES"}, "PAYMENT_DUE (medicines)"),
    person(16, "PAYMENT_DUE_PLAN", "Riya", "Saxena", "Female", 34, 164, 83.7, [], b_payment_due_plan,
           {"stage": "PAYMENT_DUE", "payFor": "PLAN", "link": False}, "PAYMENT_DUE (plan)"),
    person(17, "PAYMENT_DUE_PLAN_LINK", "Nikhil", "Joshi", "Male", 48, 171, 93.6, ["T2D"], b_payment_due_link,
           {"stage": "PAYMENT_DUE", "payFor": "PLAN", "link": True}, "PAYMENT_DUE (plan, payment link)"),
    person(18, "PRESCRIPTION_SENT", "Tara", "Mukherjee", "Female", 43, 157, 81.9, [], b_prescription_sent, {"stage": "PRESCRIPTION_SENT"}),
    person(19, "ON_THE_WAY", "Dev", "Arora", "Male", 39, 179, 102.4, [], b_on_the_way, {"stage": "ON_THE_WAY"}),
    person(20, "DELIVERED", "Aisha", "Qureshi", "Female", 36, 166, 87.2, [], b_delivered, {"stage": "DELIVERED"}),
    person(21, "IN_CARE", "Manav", "Gupta", "Male", 46, 173, 98.0, ["T2D"], b_in_care, {"stage": "IN_CARE"}),
    person(22, "SWITCH_A", "Neha", "Sharma", "Female", 38, 162, 85.5, [], b_in_care, {"stage": "IN_CARE"}, "SWITCH_A (IN_CARE)"),
    person(23, "SWITCH_B", "Amit", "Sharma", "Male", 41, 176, 97.0, [], b_in_care, {"stage": "IN_CARE"}, "SWITCH_B (IN_CARE)"),
    person(24, "DELETE_ME", "Farhan", "Siddiqui", "Male", 35, 174, 91.3, [], b_in_care, {"stage": "IN_CARE"}, "DELETE_ME (IN_CARE)"),
]


# ---------------------------------------------------------------- run

def local_only():
    s, b = call("GET", "/api/health")
    if s != 200:
        sys.exit(f"The API at {BASE} is not answering. Start it: sh supabase/tests/local/run.sh --serve")
    if not any(h in BASE for h in ("127.0.0.1", "localhost")) or not any(h in PSQL for h in ("127.0.0.1", "localhost")):
        sys.exit("This seeds and cleans test users: it runs only against the local API and database.")
    if b["data"]["integrations"].get("razorpay") == "live":
        sys.exit("Razorpay is live here: the seed pays with mock payments, which need mock mode.")


def clean():
    # rows that name the seed admin as their author, which cleanup_test_patients.sql does not clear first: deleting
    # the patients (cascade) and the admin (no action) in one statement fails on them
    sql("update plan_recommendations set assigned_by = null where assigned_by in (select id from users where mobile like '98000%')")
    r = subprocess.run(["psql", PSQL, "-q", "-v", "ON_ERROR_STOP=1", "-f", os.path.join(TESTS, "cleanup_test_patients.sql")],
                       capture_output=True, text=True)
    if r.returncode:
        sys.exit("cleanup_test_patients.sql failed:\n" + r.stderr)
    left = sql("select mobile from users where mobile like '98000100%'")
    if left:
        sys.exit(f"cleanup left seed patients behind: {left}")
    # Local stand-in, like run.sh's: the care package books Redcliffe's production package (CAMP11467, migration
    # 20261122000100), which the mock lab catalogue (integrations/redcliffe.ts MOCK_PACKAGES) does not list, so in mock
    # mode every care-package collection is refused with "That test package is not offered", in the app as here.
    # Point the local catalogue at the mock's own package so the blood test path works on this database.
    lab = one(f"select lab_package_code from care_packages where code = '{CARE_PACKAGE}'")
    if lab != "MD028":
        sql(f"update care_packages set lab_package_code = 'MD028' where code = '{CARE_PACKAGE}'")
        print(f"local only: {CARE_PACKAGE} lab package {lab} -> MD028 (the mock lab's package)")


def matches(expect, data, info):
    if data.get("stage") != expect["stage"]:
        return False
    if "nextScreen" in expect and info.get("nextScreen") != expect["nextScreen"]:
        return False
    if "nextScreen" not in expect and info.get("nextScreen") != "DASHBOARD":
        return False
    if "paid" in expect and bool(data.get("paid")) != expect["paid"]:
        return False
    if "payFor" in expect and data.get("payFor") != expect["payFor"]:
        return False
    if "link" in expect and bool(data.get("payUrl")) != expect["link"]:
        return False
    return True


def main():
    local_only()
    t0 = time.time()
    clean()
    _, admin_id, _ = login(ADMIN_MOBILE)
    sql(f"update users set role = 'ADMIN', full_name = 'Seed Admin' where id = {admin_id} and mobile like '98000%'")
    admin, _, _ = login(ADMIN_MOBILE)
    doctor, doctor_id, _ = login(DOCTOR_MOBILE)
    ctx = {"admin": admin, "doctor": doctor, "doctor_id": doctor_id}

    errors = {}
    for p in PATIENTS:
        print(f"-- {p['key']}: {p['name']} ({p['mobile']})", flush=True)
        try:
            token, pid, _ = login(p["mobile"])
            p["pid"] = pid
            p["build"](ctx, token, pid, p)
        except (SeedError, SystemExit, KeyError, IndexError, StopIteration, TypeError) as e:
            errors[p["key"]] = f"{type(e).__name__}: {e}"
            print(f"   SEED FAILED {errors[p['key']]}", flush=True)

    # each patient signs in afresh and reads their Home
    rows = []
    for p in PATIENTS:
        try:
            token, pid, info = login(p["mobile"])
            s, b = call("GET", "/api/patient/next-step", token)
            data = b.get("data") if isinstance(b, dict) else None
            data = data or {}
            good = s == 200 and matches(p["expect"], data, info)
            detail = {k: v for k, v in data.items() if k in ("payFor", "paid", "payUrl", "appointment", "order", "note")}
        except SeedError as e:
            good, data, info, detail = False, {}, {}, {"error": str(e)}
        rows.append({
            "key": p["key"], "mobile": p["mobile"], "name": p["name"], "expected": p["label"],
            "stage": data.get("stage"), "nextScreen": info.get("nextScreen"), "ok": good,
            "seedError": errors.get(p["key"]), "detail": detail, "otp": OTP,
        })

    print()
    print(f"{'mobile':<12}{'name':<20}{'stage':<40}result")
    for r in rows:
        shown = r["expected"] if r["ok"] else f"{r['expected']} (got {r['stage']})"
        print(f"{r['mobile']:<12}{r['name']:<20}{shown:<40}{'OK' if r['ok'] else 'FAIL'}")
        if not r["ok"] and r["seedError"]:
            print(f"{'':<12}{r['seedError'][:300]}")
    open_until = next((r["detail"].get("appointment", {}).get("startsAt") for r in rows if r["key"] == "CALL_OPEN"), None)
    with open(OUT, "w") as f:
        json.dump({"generatedAt": datetime.now(IST).isoformat(timespec="seconds"), "api": BASE, "otp": OTP,
                   "notes": {"CALL_OPEN": f"slot starts {open_until}; Home shows CALL_OPEN until 90 minutes after that. Re-run to refresh.",
                             "DELIVERED": "shows for 2 days after the run", "LAB_UNPAID": "the 30-minute hold is stretched to 7 days",
                             "CALL_BOOKED": "two days on, or the next day a doctor works when that day has no slots"},
                   "patients": rows}, f, indent=2, default=str)
    failed = [r for r in rows if not r["ok"]]
    print(f"\n{len(rows) - len(failed)}/{len(rows)} OK in {time.time() - t0:.0f}s. Wrote {OUT}")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
