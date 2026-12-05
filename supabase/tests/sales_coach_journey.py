"""The 23 Nov 2026 client call, against the DEPLOYED API: the sales panel, the coach's panel, payment links whose
payment starts the plan, the calls admin schedules, and who may reach what.

Usage: OTP=<TEST_OTP> ADMIN=<a test admin's mobile> python3 supabase/tests/sales_coach_journey.py
Signs in two new test patients, two new salespeople and a new coach (98000...), a test admin and the pilot's first
test doctor (9000000001). It pays nothing: a test patient's payment link is paid with admin's "play the payment".
With Razorpay live it makes real payment links for the test patient (never texted) and withdraws them. It leaves
the test people behind; remove them when the pilot is cleaned.

  roles         each role reaches only its own routes; a salesperson only their leads; a coach only their patients;
                the operations team only its desks
  pay first     the care package is paid for with no time chosen; the patient then has the blood test to book
  sales         admin assigns a customer -> the salesperson sees them -> a payment link within the plan's discount ->
                a new link replaces the last -> the app shows it to the patient -> paid: the plan starts, the sale is
                recorded with the amount and the payment ID, the patient has an invoice
  coach         a diet chart (the health coach, not the exercise plan), a call counted against the plan, a remark;
                the doctor and the patient read them; a coach never sees the sale
  calls         admin books with the salesperson -> the call is listed -> its links -> the salesperson joins
  prescription  one month at most, plan or not
  3 Dec 2026    open times are 20 minutes and never overlap; a follow-up opens 25 days after the last consultation:
                the salesperson is told the day in words and refused earlier, an admin may still book earlier
  5 Dec 2026    access: an admin adds and removes an admin (a test number, 980000...); with real data only an admin
                sees no 98000 patient in the leads, the reviews or the sales team, and a test patient by id is not
                found; a sales lead sees every lead and gives one to another salesperson, a plain salesperson cannot;
                a test patient is offered only the test doctors' times. Each flag is switched back and the lead
                given back; the removed admin keeps a sign-in that reaches nothing. Off the dashboards: admin hides
                the test patient (a salesperson cannot); their salesperson's list, admin's lead list, the lead and
                the sheet by id no longer have them, the hidden list does, the patient still signs in; brought back,
                they are listed with no salesperson and given back to theirs.
  4 Dec 2026    the salesperson books a first consultation before the review and before payment, told what is
                open; the lead's page lists the report and its salesperson opens the file, another cannot; admin
                sees it with the review; the salesperson reaches the blood test booking of their own lead only,
                books only on a payment made; a lead's source has a label, kept from the first time
  5 Dec 2026    the salesperson's WhatsApp alerts: off by default; on, a lead given to them queues TEAM_NEW_LEAD (and
                TEAM_LEAD_LATE for the time to call by); off, the row says not opted in; a lead taken away says nothing
  5 Dec 2026    recording is automatic: a patient with no sign-up consent has not said no (Join box ticked, the lead's
                page says not asked yet); the profile switch off says no, on says agreed; after the call, not recorded.
                Our own lab's report is approved by itself (mock lab only; skipped when Redcliffe is live): eligibility
                APPROVED with no note, Reviews says "Approved automatically (our own lab)", the patient told to book
"""
import json, os, sys, time, urllib.request, urllib.error, uuid
from datetime import date, datetime, timedelta, timezone

BASE = os.environ.get("BASE", "https://wcsglsrjixfrobujchen.supabase.co/functions/v1").rstrip("/")
OTP = os.environ["OTP"]
ADMIN = os.environ["ADMIN"]
RUN = str(int(time.time()))[-4:]
PATIENT, OTHER, SELLER, SELLER2, COACH, FITNESS, OPS, ADMIN2 = (f"98000{n}{RUN}" for n in (5, 4, 3, 2, 1, 6, 7, 0))
IST = timezone(timedelta(hours=5, minutes=30))
passed = 0


def call(method, path, token=None, body=None, raw=None, ctype=None):
    h = {"Accept": "application/json"}
    data = None
    if body is not None:
        data, h["Content-Type"] = json.dumps(body).encode(), "application/json"
    if raw is not None:
        data, h["Content-Type"] = raw, ctype
    if token:
        h["Authorization"] = f"Bearer {token}"
    try:
        with urllib.request.urlopen(urllib.request.Request(BASE + path, data=data, method=method, headers=h), timeout=120) as r:
            return r.status, json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            return e.code, json.loads(raw or b"null")
        except ValueError:
            return e.code, None


def opens(path, token):
    """The status of a file route (the body is the file itself, never JSON)."""
    req = urllib.request.Request(BASE + path, headers={"Authorization": f"Bearer {token}"})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            r.read()
            return r.status
    except urllib.error.HTTPError as e:
        return e.code


def upload_report(token):
    """The patient sends a report for review (purpose ELIGIBILITY): a small PNG, different on every run."""
    bd = uuid.uuid4().hex
    png = b"\x89PNG\r\n\x1a\n" + bytes(200) + RUN.encode()
    form = (f"--{bd}\r\nContent-Disposition: form-data; name=\"purpose\"\r\n\r\nELIGIBILITY\r\n"
            f"--{bd}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"report.png\"\r\nContent-Type: image/png\r\n\r\n").encode() \
        + png + f"\r\n--{bd}--\r\n".encode()
    return call("POST", "/api/reports", token, raw=form, ctype=f"multipart/form-data; boundary={bd}")


def step(name, cond, detail=""):
    global passed
    print(("PASS " if cond else "FAIL ") + name + (f"  [{json.dumps(detail, default=str)[:900]}]" if not cond else ""))
    if not cond:
        sys.exit(1)
    passed += 1


def sign_in(mobile):
    call("POST", "/api/auth/send-otp", body={"mobile": mobile})
    s, b = call("POST", "/api/auth/verify-otp", body={"mobile": mobile, "otp": OTP})
    step(f"signed in {mobile}", s == 200, b)
    return b["data"]["accessToken"], b["data"]["user"]["id"], b["data"]["user"]["role"]


def refused(token, routes):
    """Every route answers 401, 403 or 404: never data."""
    bad = [(m, p, s) for m, p in routes for s in [call(m, p, token, {} if m != "GET" else None)[0]] if s not in (401, 403, 404)]
    return not bad, bad


def main():
    admin, _, _ = sign_in(ADMIN)
    doctor, doctor_id, _ = sign_in("9000000001")
    patient, pid, _ = sign_in(PATIENT)
    other, oid, _ = sign_in(OTHER)
    sheet = lambda: call("GET", f"/api/admin/medicine/patients/{pid}", admin)[1]["data"]

    # ---------------------------------------------------------------- the sales team signs in
    names = {SELLER: f"Test Seller {RUN}", SELLER2: f"Test Seller Two {RUN}"}
    for mobile, name in names.items():
        s, b = call("POST", "/api/admin/salespeople", admin, {"fullName": name, "mobile": mobile})
        step(f"admin adds {name} with a sign-in", s == 200 and any(p["fullName"] == name and p["canSignIn"] for p in b["data"]), b)
    team = call("GET", "/api/admin/salespeople", admin)[1]["data"]
    sid, sid2 = (next(p["id"] for p in team if p["fullName"] == names[m]) for m in (SELLER, SELLER2))
    s, b = call("POST", "/api/admin/salespeople", admin, {"fullName": f"Test Clash {RUN}", "mobile": PATIENT})
    step("a patient's number cannot become a salesperson's sign-in", s == 409, b)
    seller, seller_id, role = sign_in(SELLER)
    step("the salesperson's role is SALES", role == "SALES", role)
    seller2, seller2_id, _ = sign_in(SELLER2)
    s, b = call("GET", "/api/sales/me", seller)
    step("the sales panel opens: no customers yet", s == 200 and b["data"]["patients"] == 0 and b["data"]["name"] == names[SELLER], b)

    # ---------------------------------------------------------------- who may reach what
    admin_only = [("GET", "/api/admin/medicine/patients"), ("GET", f"/api/admin/medicine/patients/{pid}"), ("GET", "/api/admin/payments"),
                  ("GET", "/api/admin/plans"), ("GET", "/api/admin/calls"), ("GET", "/api/admin/salespeople"), ("GET", "/api/admin/doctors"),
                  ("GET", "/api/admin/reviews"), ("POST", f"/api/admin/medicine/patients/{pid}/payment-links"),
                  ("PUT", f"/api/admin/medicine/patients/{pid}/plan"), ("POST", "/api/admin/salespeople"), ("PATCH", "/api/admin/plans/1"),
                  ("GET", "/api/admin/pipeline"), ("GET", f"/api/admin/patients/{pid}/lab"), ("GET", "/api/admin/lab/places?q=delhi"),
                  ("POST", f"/api/admin/patients/{pid}/lab/bookings"), ("POST", f"/api/admin/patients/{pid}/addresses"),
                  ("POST", "/api/admin/lab-bookings/LB-1/paid"), ("POST", "/api/admin/lab-bookings/LB-1/cancel"),
                  ("GET", "/api/admin/reviews/waiting"), ("GET", f"/api/admin/patients/{pid}/review")]
    doctor_only = [("GET", f"/api/doctor/patients/{pid}/page"), ("PUT", f"/api/doctor/patients/{pid}/prescription"), ("GET", "/api/doctor/patients")]
    patient_only = [("GET", "/api/patient/next-step"), ("GET", "/api/care/cart"), ("GET", "/api/care/coach-plans"), ("GET", "/api/payments")]
    sales_only = [("GET", "/api/sales/me"), ("GET", "/api/sales/patients"), ("GET", f"/api/sales/patients/{pid}"), ("GET", "/api/sales/plans"),
                  ("POST", f"/api/sales/patients/{pid}/payment-links"), ("POST", f"/api/sales/patients/{pid}/sale")]
    coach_only = [("GET", "/api/coach/patients"), ("GET", f"/api/coach/patients/{pid}"), ("PUT", f"/api/coach/patients/{pid}/plans/diet"),
                  ("POST", f"/api/coach/patients/{pid}/calls")]
    files = [("GET", "/api/files/prescriptions/1"), ("GET", "/api/files/reports/1")]
    # 4 Dec 2026: the address search for a blood test is a salesperson's too (no patient in it); the rest of the blood
    # test routes answer them only for their own lead, and pid is nobody's yet
    ok, bad = refused(seller, [r for r in admin_only if "/lab/places" not in r[1]] + doctor_only + patient_only + coach_only + files)
    step("a salesperson reaches nothing of admin's, a doctor's, a patient's or a coach's", ok, bad)
    ok, bad = refused(other, admin_only + doctor_only + sales_only + coach_only)
    step("a patient reaches nothing of admin's, a doctor's, sales' or a coach's", ok, bad)
    ok, bad = refused(doctor, [r for r in admin_only if r[1] != "/api/admin/doctors"] + sales_only + coach_only)
    step("a doctor reaches nothing of admin's, sales' or a coach's", ok, bad)
    s, b = call("GET", f"/api/sales/patients?q={PATIENT}", admin)
    step("an admin reaches every lead through the same routes", s == 200 and any(x["id"] == str(pid) for x in b["data"]), b)
    ok, bad = refused(None, admin_only + sales_only + coach_only + doctor_only + patient_only)
    step("nothing opens without a sign-in", ok, bad)

    # ---------------------------------------------------------------- blood tests: the patient's two days, the team's side
    day = lambda n: (datetime.now(IST) + timedelta(days=n)).date().isoformat()
    for n, words in ((0, "today"), (3, "three days ahead")):
        s, b = call("GET", f"/api/labs/slots?addressId=1&date={day(n)}", patient)
        step(f"a patient cannot book a blood test for {words}", s == 400 and "tomorrow" in b["message"], b)
    s, b = call("POST", "/api/labs/bookings", patient, {"packageCode": "X", "addressId": 1, "collectionDate": day(4), "slotId": 1})
    step("nor hold a time beyond the day after tomorrow", s == 400 and "tomorrow" in b["message"], b)
    s, b = call("GET", "/api/admin/pipeline", admin)
    step("admin sees who to call, by where they are stuck", s == 200
         and set(b["data"]) == {"bloodTest", "paidNoTest", "labProblem", "consultation", "plan", "coach"}, b)

    # ---------------------------------------------------------------- pay first, then book
    s, b = call("POST", "/api/payments/orders", other, {"purpose": "CARE_PACKAGE", "referenceId": "LAB_AND_CONSULT"})
    step("the care package is paid for first: the order is for its price, with no time chosen",
         s == 200 and b["data"]["amountPaise"] > 0 and b["data"]["lineItems"], b)
    s, b = call("POST", f"/api/admin/patients/{oid}/lab/credit", admin, {"paymentRef": "pay_TESTCARE" + RUN})
    step("a payment taken outside the app is recorded before any booking", s == 200, b)
    s, b = call("GET", "/api/eligibility", other)
    step("the patient has paid and has the blood test to book", s == 200 and b["data"]["labCredit"] is True, b)
    s, b = call("GET", "/api/patient/next-step", other)
    step("their app says: book your home blood test", b["data"]["stage"] == "BOOK_BLOOD_TEST", b["data"])
    s, b = call("POST", "/api/payments/orders", other, {"purpose": "CARE_PACKAGE", "referenceId": "LAB_AND_CONSULT"})
    step("it cannot be paid for twice", s == 409, b)
    s, b = call("GET", "/api/admin/pipeline", admin)
    step("the team's list has them: paid, blood test not booked", any(x["patientId"] == str(oid) for x in b["data"]["paidNoTest"]), b["data"]["paidNoTest"][:3])
    s, b = call("GET", f"/api/admin/patients/{oid}/lab", admin)
    step("and a time booked for them now would cost nothing", b["data"]["credit"] is True, b)
    s, b = call("DELETE", f"/api/admin/patients/{oid}/lab/credit", admin)
    step("a refund takes the payment back out", s == 200 and call("GET", "/api/eligibility", other)[1]["data"]["labCredit"] is False, b)

    # 5 Dec 2026: our own lab's report approves the blood tests by itself. Only with the mock lab: with Redcliffe live a
    # paid booking would send a real collector, so the hold is let go and the steps are skipped.
    s, b = call("POST", "/api/address/add", other, {"addressLine": "House 7, Sector 56", "city": "Gurugram", "state": "Haryana",
                                                     "pincode": "122011", "latitude": 28.42, "longitude": 77.1, "isPrimary": True})
    home = (b.get("data") or {}).get("addressId") if s in (200, 201) else None
    care = next((p for p in call("GET", "/api/care-packages", other)[1].get("data") or [] if p["includesLabTests"]), None)
    times = (call("GET", f"/api/labs/slots?date={day(1)}&addressId={home}", other)[1] or {}).get("data") if home else None
    times = times if isinstance(times, list) else [x for v in (times or {}).values() for x in v]
    held = {}
    if home and care and times:
        s, b = call("POST", "/api/labs/bookings", other, {
            "packageCode": care["labPackageCode"], "carePackageCode": care["code"], "addressId": int(home), "collectionDate": day(1),
            "slotId": str(times[0]["slotId"]), "patient": {"name": "Lab Check", "age": 41, "gender": "Female", "mobile": OTHER, "email": "lab@example.com"}})
        held = (b or {}).get("data") or {}
    if not str(held.get("partnerBookingId") or "").startswith("RC-MOCK"):
        print("SKIP our own lab's report approved by itself (the lab is live, or no collection time could be held)")
        if held.get("id"):
            call("POST", f"/api/labs/bookings/{held['id']}/cancel", other, {"reason": "Test: let the hold go"})
    else:
        s, b = call("POST", f"/api/admin/lab-bookings/{held['id']}/paid", admin, {"paymentRef": "TESTLAB" + RUN})
        step("admin marks the home blood test paid: it is booked", s == 200 and b["data"]["status"] == "BOOKED", b)
        s, b = call("POST", f"/api/admin/lab-bookings/{held['id']}/simulate", admin, {"event": "REPORT_READY"})
        step("the lab's report comes in (simulated)", s == 200 and b["data"]["status"] == "REPORT_READY", b)
        s, b = call("GET", "/api/eligibility", other)
        step("our own lab's report is approved by itself, with no note: the consultation can be booked",
             s == 200 and b["data"]["stage"] == "APPROVED" and b["data"]["reviewNote"] is None, b)
        s, b = call("GET", "/api/admin/reviews", admin)
        got = next((r for r in b["data"]["decided"] if str(r["patientId"]) == str(oid)), None) if s == 200 else None
        step("Reviews lists it decided, automatically, with the report approved", got and got["stage"] == "APPROVED"
             and got["decidedBy"] == "Approved automatically (our own lab)" and any(r["source"] == "LAB" and r["reviewStatus"] == "APPROVED"
                                                                                  for r in got["reports"]), got)
        got = [m for m in call("GET", f"/api/admin/medicine/messages?patientId={oid}", admin)[1]["data"] if m["patientId"] == str(oid)]
        step("the patient is told to book, as when an admin approves", any(m["kind"] == "REVIEW_APPROVED" for m in got), [m["kind"] for m in got])

    # ---------------------------------------------------------------- the operations team: one desk, only its work
    s, b = call("POST", "/api/admin/team", admin, {"fullName": f"Test Desk {RUN}", "mobile": OPS, "desks": ["BLOOD_TESTS"]})
    step("admin adds someone to the blood test desk", s == 200, b)
    ops_id = next(x["id"] for x in b["data"] if x["mobile"] == OPS)
    ops, _, role = sign_in(OPS)
    step("their role is OPS", role == "OPS", role)
    s, b = call("GET", "/api/admin/pipeline", ops)
    step("the blood test desk sees its own lists, and none of the others", s == 200 and b["data"]["plan"] == [] and b["data"]["consultation"] == []
         and b["data"]["coach"] == [], {k: len(v) for k, v in b["data"].items()})
    s, b = call("GET", f"/api/admin/patients/{pid}/lab", ops)
    step("and opens a patient's blood test bookings", s == 200, b)
    ok, bad = refused(ops, [("GET", "/api/admin/calls"), ("GET", "/api/admin/medicine/orders"), ("GET", "/api/admin/payments"),
                            ("GET", "/api/admin/medicine/tasks"), ("PUT", f"/api/admin/medicine/patients/{pid}/plan"),
                            ("POST", f"/api/admin/medicine/patients/{pid}/consultations"), ("GET", "/api/admin/team"), ("POST", "/api/admin/coaches"),
                            ("GET", "/api/admin/reviews"), ("PATCH", "/api/admin/plans/1")] + sales_only + coach_only + doctor_only + patient_only)
    step("but nothing of the other desks, of admin's, of sales', a coach's, a doctor's or a patient's", ok, bad)
    s, b = call("PATCH", f"/api/admin/team/{ops_id}", admin, {"desks": []})
    step("admin takes them off the team", s == 200, b)
    s, b = call("GET", "/api/admin/pipeline", ops)
    step("and they are signed out at once", s == 401, b)
    s, b = call("POST", "/api/admin/coaches", admin, {"fullName": f"Test Fitness {RUN}", "mobile": FITNESS, "kind": "FITNESS"})
    step("admin adds a fitness coach", s == 200 and b["data"]["kind"] == "FITNESS", b)
    s, b = call("GET", f"/api/admin/patients/{pid}/lab", admin)
    step("admin opens what booking a blood test for the patient needs", s == 200 and b["data"]["bookings"] == [] and b["data"]["priceRupees"], b)

    # ---------------------------------------------------------------- a customer is assigned
    s, b = call("GET", f"/api/sales/patients/{pid}", seller)
    step("a salesperson cannot open a patient who is not theirs", s == 404, b)
    # 5 Dec 2026: the salesperson's WhatsApp alerts, off until they turn them on
    s, b = call("GET", "/api/sales/whatsapp", seller)
    step("the salesperson's WhatsApp alerts start off", s == 200 and b["data"]["on"] is False and b["data"]["mobile"] == SELLER, b)
    s, b = call("PUT", "/api/sales/whatsapp", seller, {"on": True})
    step("the salesperson turns them on", s == 200 and call("GET", "/api/sales/whatsapp", seller)[1]["data"]["on"] is True, b)
    s, b = call("PUT", "/api/sales/whatsapp", admin, {"on": True})
    step("an admin has no sales alerts to turn on", s == 403, b)
    s, b = call("PATCH", f"/api/admin/medicine/patients/{pid}/salesperson", admin, {"salespersonId": sid})
    step("admin assigns the patient to the salesperson", s == 200, b)
    alerts = lambda who: [m for m in call("GET", "/api/admin/medicine/messages", admin)[1]["data"] if m["patientId"] == str(who)]
    got = alerts(seller_id)
    step("the salesperson is told on WhatsApp (test mode: recorded as sent), and the late alert waits for the time to call by",
         any(m["kind"] == "TEAM_NEW_LEAD" and (m["status"] == "SENT" or m["skipReason"] == "Test account: not sent") for m in got)
         and any(m["kind"] == "TEAM_LEAD_LATE" and m["status"] == "QUEUED" and m["sendAfter"] > datetime.now(IST).isoformat() for m in got), got)
    s, b = call("PATCH", f"/api/admin/medicine/patients/{oid}/salesperson", admin, {"salespersonId": sid2})
    got = alerts(seller2_id)
    step("a salesperson who has not turned them on is sent nothing, and the row says why", s == 200
         and any(m["kind"] == "TEAM_NEW_LEAD" and m["status"] == "SKIPPED" and m["skipReason"] == "Not opted in to WhatsApp" for m in got), got)
    call("PATCH", f"/api/admin/medicine/patients/{oid}/salesperson", admin, {"salespersonId": None})
    step("a lead taken away says nothing", len(alerts(seller2_id)) == len(got), alerts(seller2_id))
    s, b = call("GET", "/api/sales/patients", seller)
    step("the salesperson sees their customer, and only them", s == 200 and [p["id"] for p in b["data"]] == [str(pid)], b)
    s, b = call("GET", f"/api/sales/patients/{pid}", seller)
    step("and opens them: where they stand, no plan, no links", s == 200 and b["data"]["lead"]["planName"] is None
         and b["data"]["lead"]["stage"] in ("NEW", "PAID") and b["data"]["links"] == [] and b["data"]["sale"] is None, b)
    # 4 Dec 2026: the report is where the salesperson looks for it, and they book their own lead's blood test
    s, b = upload_report(patient)
    step("the patient sends a report for review", s in (200, 201) and b["data"]["reviewStatus"] == "UNDER_REVIEW", b)
    rep = str(b["data"]["id"])
    s, b = call("GET", f"/api/sales/patients/{pid}", seller)
    got = next((r for r in b["data"].get("reports", []) if str(r["id"]) == rep), None) if s == 200 else None
    step("the lead's page lists it, waiting for the review, with its file", got and got["reviewStatus"] == "UNDER_REVIEW"
         and got["source"] == "UPLOADED" and got["file"] == f"/api/files/reports/{rep}", b)
    step("their salesperson opens the file", opens(f"/api/files/reports/{rep}", seller) == 200)
    step("another salesperson cannot", opens(f"/api/files/reports/{rep}", seller2) == 404)
    s, b = call("GET", f"/api/admin/patients/{pid}/review", admin)
    step("admin sees it where the patient is, with the review to decide", s == 200 and b["data"]["review"]["stage"] == "UNDER_REVIEW"
         and any(str(r["id"]) == rep for r in b["data"]["reports"]), b)
    s, b = call("GET", "/api/admin/reviews/waiting", admin)
    step("and admin's menu counts what waits", s == 200 and b["data"]["waiting"] >= 1, b)
    s, b = call("GET", f"/api/admin/patients/{pid}/lab", seller)
    step("the salesperson opens their lead's blood test booking", s == 200 and "bookings" in b["data"], b)
    s, b = call("GET", f"/api/admin/patients/{pid}/lab", seller2)
    step("another salesperson cannot", s == 404, b)
    s, b = call("POST", f"/api/admin/patients/{pid}/lab/bookings", seller, {"addressId": 1, "collectionDate": day(1), "slotId": 1})
    step("the salesperson books a blood test only on a payment already made", s == 409 and "not paid" in (b or {}).get("message", ""), b)
    ok, bad = refused(seller, [("POST", f"/api/admin/patients/{pid}/lab/credit"), ("POST", "/api/admin/lab-bookings/LB-1/paid"),
                               ("POST", "/api/admin/lab-bookings/LB-1/payment-link"), ("POST", "/api/admin/lab-bookings/LB-1/cancel")])
    step("payments, payment links and cancelling a blood test stay with the team", ok, bad)
    s, b = call("POST", f"/api/sales/patients/{pid}/updates", seller, {})
    step("a call note needs something in it", s == 400, b)
    tomorrow = (datetime.now(IST) + timedelta(days=1)).date().isoformat()
    s, b = call("POST", f"/api/sales/patients/{pid}/updates", seller, {"callStatus": "FOLLOW_UP", "remark": "Asked to call after 6", "followUpOn": tomorrow})
    step("the salesperson notes a call and when to call again", s == 200, b)
    lead = call("GET", "/api/sales/patients", seller)[1]["data"][0]
    step("the lead shows the note", lead["status"] == "FOLLOW_UP" and lead["followUpOn"] == tomorrow and lead["remark"] == "Asked to call after 6", lead)
    s, b = call("POST", f"/api/sales/patients/{pid}/updates", seller, {"callStatus": "FOLLOW_UP"})
    step("a follow-up needs its day", s == 400, b)
    s, b = call("POST", f"/api/sales/patients/{pid}/updates", seller, {"callStatus": "LOST"})
    step("lost needs its reason", s == 400, b)
    s, b = call("POST", f"/api/sales/patients/{pid}/updates", seller, {"callStatus": "LOST", "reason": "MONEY"})
    lead = call("GET", "/api/sales/patients", seller)[1]["data"][0]
    step("marked lost with a reason; the day to call again is gone", s == 200 and lead["status"] == "LOST"
         and lead["reason"] == "MONEY" and lead["followUpOn"] is None and lead["callBy"] is None, lead)
    s, b = call("POST", f"/api/sales/patients/{pid}/updates", seller, {"remark": "Called back, wants the plan"})
    lead = call("GET", "/api/sales/patients", seller)[1]["data"][0]
    step("a remark alone keeps the status", s == 200 and lead["status"] == "LOST" and lead["remark"] == "Called back, wants the plan", lead)
    s, b = call("GET", "/api/sales/numbers", seller)
    step("the day's count: seven days, today first, with today's calls", s == 200 and len(b["data"]) == 7
         and b["data"][0]["day"] == datetime.now(IST).date().isoformat() and b["data"][0]["calls"] >= 3, b)
    # a new sign-up goes to a salesperson switched on for new leads, and is to be called within 30 minutes
    s, b = call("PATCH", f"/api/admin/salespeople/{sid}", admin, {"newLeads": True})
    step("admin switches new leads on for the salesperson", s == 200 and next(x for x in b["data"] if x["id"] == str(sid))["newLeads"] is True, b)
    newcomer = f"980008{RUN}"
    sign_in(newcomer)
    s, b = call("GET", f"/api/sales/patients?q={newcomer}", admin)
    got = b["data"][0] if s == 200 and b["data"] else {}
    step("a new sign-up is given to a salesperson by itself, not called yet, with the time to call by",
         got.get("salespersonId") and got.get("status") is None and got.get("callBy"), b)
    # a number given on the free check is a lead before any code is entered, with what they answered
    typed = f"980009{RUN}"
    typed_lead = {"mobile": typed, "firstName": "Typed", "lastName": "Only", "email": "typed@example.com", "consent": True,
                  "firstStep": "LAB", "answers": {"gender": "Female", "ageYears": 41, "heightCm": 160, "weightKg": 82, "weightLossExperience": ["SELF_DIET"],
                                                  "noConditions": False, "conditions": [{"code": "T2D"}]},
                  # 4 Dec 2026: where they came from, as the public site keeps it on the first page of the visit
                  "source": {"utmSource": "facebook", "utmMedium": "paid_social", "utmCampaign": f"test-{RUN}", "clickId": "fbclid",
                             "referrer": "l.facebook.com", "landing": "/"}}
    s, b = call("POST", "/api/leads", None, typed_lead)
    step("the free check hands over a number with consent", s == 200, b)
    s, b = call("GET", f"/api/sales/patients?q={typed}", admin)
    got = b["data"][0] if s == 200 and b["data"] else {}
    step("it is a lead at once: named, not verified, with its answers, the Nano plan not paid, to be called",
         got.get("name") == "Typed Only" and got.get("verified") is False and got.get("age") == 41 and got.get("bmi") == 32
         and got.get("conditions") == "Type 2 diabetes" and got.get("firstStep") == "LAB" and got.get("nanoPaid") is False
         and got.get("stage") == "NEW" and got.get("callBy") and got.get("salespersonId"), got)
    typed_id = got.get("id")
    step("its source has one label, with the campaign", got.get("source") == "Meta ad" and got.get("campaign") == f"test-{RUN}", got)
    call("POST", "/api/leads", None, {**typed_lead, "source": {"referrer": "www.google.com", "landing": "/tools/bmi"}})
    got = call("GET", f"/api/sales/patients?q={typed}", admin)[1]["data"][0]
    step("a later check never changes where they first came from", got["source"] == "Meta ad" and got["campaign"] == f"test-{RUN}", got)
    s, b = call("GET", "/api/sales/numbers", admin)
    step("the day's count says how many new leads came from ads", s == 200 and b["data"][0]["fromAds"] >= 1, b)
    s, b = call("GET", f"/api/sales/patients?q={newcomer}", admin)
    step("a sign-up that left no source (as every lead before 4 Dec) says Not recorded", s == 200 and b["data"][0]["source"] == "Not recorded", b)
    s, b = call("POST", f"/api/sales/patients/{typed_id}/nano-link", admin)
    step("a payment link for the Nano plan is made", s == 200 and b["data"]["url"].startswith("http") and b["data"]["amountRupees"] > 0, b)
    d = call("GET", f"/api/sales/patients/{typed_id}", admin)[1]["data"]
    step("the lead shows the link waiting", d["nanoLink"] and d["nanoLink"]["status"] == "CREATED" and d["lead"]["nanoLinkAt"] and d["nano"]["priceRupees"] == b["data"]["amountRupees"], d.get("nanoLink"))
    s, b = call("POST", f"/api/sales/payment-links/{d['nanoLink']['id']}/cancel", admin)
    step("and it can be withdrawn", s == 200 and call("GET", f"/api/sales/patients/{typed_id}", admin)[1]["data"]["nanoLink"] is None, b)
    s, b = call("POST", "/api/leads", None, {"mobile": typed, "consent": False})
    step("without consent nothing is kept (and nothing is said)", s == 200, b)
    s, b = call("PATCH", f"/api/admin/salespeople/{sid}", admin, {"newLeads": False})
    step("and new leads are switched off again", s == 200, b)
    # the leads this run made go back to nobody, so no salesperson's list fills with test rows
    newcomer_id = call("GET", f"/api/sales/patients?q={newcomer}", admin)[1]["data"][0]["id"]
    for lead_id in (oid, newcomer_id, typed_id):
        call("PATCH", f"/api/admin/medicine/patients/{lead_id}/salesperson", admin, {"salespersonId": None})
    s, b = call("POST", f"/api/sales/patients/{pid}/updates", seller2, {"remark": "x"})
    step("another salesperson cannot write on the lead", s == 404, b)
    s, b = call("PUT", f"/api/sales/patients/{pid}/sale-form", seller, {"condition": "Obesity"})
    step("the sales form waits for the payment", s == 409, b)
    s, b = call("GET", f"/api/sales/patients/{pid}", seller2)
    step("another salesperson cannot", s == 404, b)

    # ---------------------------------------------------------------- the payment link
    s, plans = call("GET", "/api/admin/plans", admin)
    plan = plans["data"][0]
    was = plan["maxDiscountPercent"]
    s, b = call("PATCH", f"/api/admin/plans/{plan['id']}", admin, {"maxDiscountPercent": 10})
    step("admin lets salespeople take up to 10% off the plan", s == 200 and b["data"][0]["maxDiscountPercent"] == 10, b)
    s, b = call("GET", "/api/sales/plans", seller)
    on_sale = next(p for p in b["data"] if p["id"] == plan["id"])
    step("the salesperson sees the plan, what it includes and their limit", on_sale["maxDiscountPercent"] == 10 and on_sale["doctorConsults"] == plan["months"]
         and on_sale["coachCalls"] == plan["months"] * 4, on_sale)
    form = {"planId": plan["id"], "discountPercent": 20, "coachPreference": "Hindi, evenings", "note": "Wants to start next week"}
    s, b = call("POST", f"/api/sales/patients/{pid}/payment-links", seller, form)
    step("a discount over the limit is refused", s == 400, b)
    s, b = call("POST", f"/api/sales/patients/{pid}/payment-links", seller, {**form, "discountPercent": 10})
    price = round(plan["priceRupees"] * 0.9)
    step("the salesperson makes a payment link at 10% off", s == 200 and b["data"]["url"].startswith("http") and b["data"]["amountRupees"] == price
         and b["data"]["texted"] is False, b)
    first = b["data"]["id"]
    s, b = call("GET", "/api/patient/next-step", patient)
    step("the app shows the patient the same link and price", s == 200 and b["data"]["stage"] == "PAYMENT_DUE" and b["data"].get("payUrl")
         and b["data"]["bill"]["totalPaise"] == price * 100, b["data"])
    s, b = call("POST", f"/api/sales/payment-links/{first}/check", seller2)
    step("another salesperson cannot touch the link", s == 404, b)
    s, b = call("POST", f"/api/sales/payment-links/{first}/check", seller)
    step("checking it: not paid yet", s == 200 and b["data"]["status"] == "CREATED", b)
    s, b = call("POST", f"/api/sales/patients/{pid}/payment-links", seller, {**form, "discountPercent": 0})
    step("a new link at the full price", s == 200 and b["data"]["amountRupees"] == plan["priceRupees"], b)
    link = b["data"]["id"]
    links = call("GET", f"/api/sales/patients/{pid}", seller)[1]["data"]["links"]
    step("replaces the last: one link waits", [l["status"] for l in links] == ["CREATED", "CANCELLED"] and links[0]["id"] == link, links)
    s, b = call("POST", f"/api/sales/patients/{pid}/sale", seller, {"planId": plan["id"], "paymentId": "pay_NotARealOne" + RUN})
    step("a payment ID Razorpay does not know starts nothing", s in (400, 409), b)
    s, b = call("POST", f"/api/admin/payment-links/{link}/simulate-paid", seller)
    step("only an admin can play a test payment", s == 403, b)

    # ---------------------------------------------------------------- paid: the plan starts by itself
    s, b = call("POST", f"/api/admin/payment-links/{link}/simulate-paid", admin)
    step("the link is paid (test)", s == 200, b)
    p = sheet()["patient"]
    sale = p["planSale"]
    step("the plan started, with the sale recorded from the link", p["plan"] == plan["name"] and sale["salesperson"] == names[SELLER]
         and sale["coachPreference"] == "Hindi, evenings" and sale["paid"]["where"] == "LINK" and sale["paid"]["amountRupees"] == plan["priceRupees"]
         and sale["paid"]["ref"].startswith("pay_"), p)
    step("a health coach and a fitness coach were assigned when the plan started; fitness starts three weeks in",
         p["coach"] is not None and p["fitnessCoach"] is not None and p["fitnessCoach"]["startsOn"] > datetime.now(IST).date().isoformat(), p)
    d = call("GET", f"/api/sales/patients/{pid}", seller)[1]["data"]
    step("the salesperson sees the sale, filled in from the payment, with the form to fill in",
         d["lead"]["stage"] == "ON_PLAN" and d["lead"]["status"] == "WON" and d["lead"]["formDue"] is True and d["sale"]["paymentId"].startswith("pay_")
         and d["sale"]["amountRupees"] == plan["priceRupees"] and d["sale"]["salesperson"] == names[SELLER] and d["sale"]["submittedAt"] is None, d["sale"])
    s, b = call("PUT", f"/api/sales/patients/{pid}/sale-form", seller,
                {"condition": "Obesity", "programme": "Weight care", "note": "Starts Monday"})
    step("the salesperson fills in the sales form", s == 200, b)
    d = call("GET", f"/api/sales/patients/{pid}", seller)[1]["data"]
    step("and it is kept with the sale", d["lead"]["formDue"] is False and d["sale"]["condition"] == "Obesity" and d["sale"]["programme"] == "Weight care"
         and d["sale"]["coachPreference"] == "Hindi, evenings" and d["sale"]["submittedBy"], d["sale"])
    s, b = call("GET", "/api/payments", patient)
    step("the patient has the payment, with an invoice number", s == 200 and any(x["id"] == link and x["invoiceNumber"] for x in b["data"]), b)
    s, b = call("GET", "/api/patient/next-step", patient)
    step("and is no longer asked to pay", b["data"].get("stage") != "PAYMENT_DUE", b["data"])
    s, b = call("POST", f"/api/admin/payment-links/{link}/simulate-paid", admin)
    step("a paid link cannot be paid again", s == 409, b)
    s, b = call("POST", f"/api/sales/patients/{pid}/payment-links", seller, form)
    step("someone on a plan gets no new link", s in (400, 409), b)
    s, b = call("GET", "/api/admin/payments", admin)
    mine = next((l for l in b["data"]["links"] if l["id"] == link), None)
    step("admin's Payments shows who paid", mine and mine["status"] == "PAID" and mine["patientMobile"] == PATIENT and mine["paymentId"], mine)
    s, b = call("GET", "/api/sales/me", seller)
    step("the sale counts for the salesperson", b["data"]["plansSold"] == 1 and b["data"]["patients"] >= 1, b)

    # ---------------------------------------------------------------- the coach
    s, b = call("POST", "/api/admin/coaches", admin, {"fullName": f"Test Coach {RUN}", "mobile": COACH})
    step("admin adds a coach", s == 200, b)
    coach_id = b["data"]["id"]
    coach, _, _ = sign_in(COACH)
    s, b = call("GET", f"/api/coach/patients/{pid}", coach)
    step("a coach cannot open a patient who is not theirs", s == 404, b)
    call("PATCH", f"/api/admin/medicine/patients/{pid}/fitness-coach", admin, {"coachId": None})
    s, b = call("PATCH", f"/api/admin/medicine/patients/{pid}/coach", admin, {"coachId": coach_id})
    step("admin makes them the patient's health coach", s == 200, b)
    s, b = call("GET", "/api/coach/patients", coach)
    step("the coach sees their patient, and only them", s == 200 and [x["id"] for x in b["data"]] == [str(pid)] and b["data"][0]["asHealth"]
         and not b["data"][0]["asFitness"], b)
    s, b = call("PUT", f"/api/coach/patients/{pid}/plans/diet", coach, {"text": "Breakfast: two eggs and one roti.\nLunch: dal, sabzi, salad."})
    step("the health coach writes the diet chart", s == 200, b)
    s, b = call("PUT", f"/api/coach/patients/{pid}/plans/fitness", coach, {"text": "Walk 30 minutes every day."})
    step("but not the exercise plan: that is the fitness coach's", s == 403, b)
    s, b = call("POST", f"/api/coach/patients/{pid}/calls", coach, {"note": "First call: explained the chart"})
    step("the coach logs a call", s == 200, b)
    s, b = call("POST", f"/api/coach/patients/{pid}/calls", coach, {"calledOn": "2999-01-01"})
    step("a call cannot be logged ahead of time", s == 400, b)
    s, b = call("POST", f"/api/admin/medicine/patients/{pid}/remarks", coach, {"text": "Followed the chart on most days."})
    step("and writes a remark for the doctor", s == 200, b)
    s, b = call("GET", f"/api/coach/patients/{pid}", coach)
    d = b["data"]
    step("the coach's page: the plan and what it includes, the chart, the call counted, the remark",
         d["plan"]["coachCalls"] == plan["months"] * 4 and d["diet"]["versions"] == 1 and d["healthCallsMade"] == 1 and len(d["remarks"]) == 1
         and d["can"] == {"health": True, "fitness": False}, d)
    s, b = call("GET", f"/api/admin/medicine/patients/{pid}", coach)
    step("a coach never sees the sale", s == 200 and b["data"]["patient"]["planSale"] is None and b["data"]["patient"]["salesperson"] is None
         and b["data"]["links"] == [], b["data"]["patient"])
    ok, bad = refused(coach, sales_only + doctor_only + patient_only + [r for r in admin_only if "/medicine/patients" not in r[1]]
                      + [("GET", f"/api/coach/patients/{oid}"), ("POST", f"/api/admin/medicine/patients/{pid}/payment-links")])
    step("a coach reaches nothing of sales', a doctor's, a patient's or admin's, nor another patient", ok, bad)
    s, b = call("GET", "/api/care/coach-plans", patient)
    step("the patient reads the diet chart in the app", s == 200 and b["data"]["diet"]["by"] == f"Test Coach {RUN}" and b["data"]["fitness"] is None, b)
    call("PUT", f"/api/admin/medicine/patients/{pid}/doctors/{doctor_id}", admin)
    s, b = call("GET", f"/api/doctor/patients/{pid}/page", doctor)
    step("the doctor reads the chart, the calls and the remark", s == 200 and b["data"]["coach"]["diet"]["text"].startswith("Breakfast")
         and b["data"]["coach"]["healthCallsMade"] == 1 and len(b["data"]["coachRemarks"]) == 1, b["data"].get("coach"))
    inc = sheet()["included"]
    step("admin sees what the plan includes against what has happened", inc["coachCalls"] == plan["months"] * 4 and inc["coachCallsMade"] == 1
         and inc["doctorConsults"] == plan["months"], inc)

    # ---------------------------------------------------------------- one month at most, on a plan too
    rx = f"/api/doctor/patients/{pid}/prescription"
    line = {"key": "a", "medicineId": None, "name": "Test Vitamin D 60000 IU", "dose": "1 capsule", "frequency": "WEEKLY",
            "frequencyOther": "", "durationValue": 2, "durationUnit": "MONTHS", "intake": "WITH_FOOD"}
    call("PUT", rx, doctor, {"diagnosis": "Obesity", "patientHistory": "", "remarks": "", "advice": "", "medicines": [line]})
    s, b = call("POST", f"{rx}/pdf", doctor)
    step("a two-month line is refused for a patient on a plan: every prescription is one month", s >= 400 and "one month" in (b or {}).get("message", ""), b)
    call("DELETE", rx, doctor)

    # ---------------------------------------------------------------- the calls admin schedules
    free = []
    for n in range(1, 8):
        day = (datetime.now(IST) + timedelta(days=n)).date().isoformat()
        s, b = call("GET", f"/api/schedule/slots/{doctor_id}/{day}", admin)
        free = [x for x in (b.get("data") or []) if x["Status"] == "Available"] if s == 200 else []
        if free:
            break
    if not free:
        print("SKIP the calls (the test doctor has no free times in the next week)")
    else:
        # 3 Dec 2026: consultation times are 20 minutes (a 30-minute one booked before stays), and none overlaps another
        mins = lambda t: int(t[:2]) * 60 + int(t[3:5])
        rows = sorted(call("GET", f"/api/schedule/slots/{doctor_id}/{day}", admin)[1]["data"], key=lambda x: x["StartTime"])
        step("open times are 20 minutes long", all(mins(x["EndTime"]) - mins(x["StartTime"]) == 20 for x in rows if x["Status"] == "Available"), rows)
        step("and no two times overlap", all(mins(a["EndTime"]) <= mins(z["StartTime"]) for a, z in zip(rows, rows[1:])), rows)
        s, b = call("POST", f"/api/admin/medicine/patients/{pid}/consultations", admin, {"slotId": free[0]["SlotId"], "salespersonId": sid2})
        step("admin books a consultation and names the salesperson on it", s == 200, b)
        cid = b["data"]["appointmentId"]
        step("the patient is now that salesperson's", sheet()["patient"]["salespersonId"] == sid2)
        s, b = call("GET", "/api/admin/calls", admin)
        row = next((a for a in b["data"]["upcoming"] if a["id"] == cid), None)
        step("the call is on admin's list, with the doctor and the salesperson", row and row["salesperson"] == names[SELLER2]
             and row["patientMobile"] == PATIENT, row)
        s, b = call("GET", f"/api/admin/consultations/{cid}/links", admin)
        step("admin gets the video links for the patient, the doctor and the salesperson", s == 200 and b["data"]["patient"].startswith("http")
             and b["data"]["doctor"].startswith("http") and b["data"]["sales"].startswith("http")
             and len({b["data"]["patient"].split("?")[0], b["data"]["doctor"].split("?")[0]}) == 2, b)
        s, b = call("GET", f"/api/admin/consultations/{cid}/links", seller2)
        step("only an admin gets every link", s == 403, b)
        s, b = call("GET", f"/api/sales/consultations/{cid}/join", seller2)
        step("the salesperson joins their customer's call", s == 200 and b["data"]["url"].startswith("http"), b)
        s, b = call("GET", f"/api/sales/consultations/{cid}/join", seller)
        step("the earlier salesperson cannot", s == 404, b)
        s, b = call("GET", f"/api/sales/patients/{pid}", seller2)
        step("the call is on the salesperson's customer page", s == 200 and any(a["id"] == cid and a["joinable"] for a in b["data"]["consultations"]), b)
        # 5 Dec 2026: recording is automatic. The test patient gave no sign-up consents (as everyone before 4 Dec), so
        # they have not said no: their Join box starts ticked and the page says not asked yet. The profile switch
        # says no for every call, and yes again.
        rec = lambda which: next((a["recording"] for a in call("GET", f"/api/sales/patients/{pid}", seller2)[1]["data"]["consultations"]
                                  if a["id"] == str(which)), None)
        step("the page says recording has not been asked yet", rec(cid) == "NOT_ASKED", b["data"]["consultations"])
        s, b = call("GET", "/api/patient/profile", patient)
        step("the patient's Join box starts ticked: they never said no", s == 200 and b["data"]["recordCalls"] is True, b)
        s, b = call("PATCH", "/api/patient/privacy", patient, {"recordCalls": False})
        step("the patient turns recording off for every call", s == 200 and call("GET", "/api/patient/profile", patient)[1]["data"]["recordCalls"] is False, b)
        step("and the page says they said no", rec(cid) == "SAID_NO")
        s, b = call("PATCH", "/api/patient/privacy", patient, {"recordCalls": True})
        step("turned back on, the page says they agreed", s == 200 and rec(cid) == "AGREED", b)
        # the salesperson books and moves consultations for their own leads
        s, b = call("GET", f"/api/sales/patients/{pid}/slots?date={day}", seller2)
        step("with one booked, the salesperson is told to change its time instead, and sees the doctor's free times",
             s == 200 and "already booked" in (b["data"]["why"] or "") and isinstance(b["data"]["slots"], list), b)
        if len(free) > 1:
            s, b = call("POST", f"/api/sales/consultations/{cid}/move", seller, {"slotId": free[1]["SlotId"]})
            step("another salesperson cannot move it", s == 404, b)
            s, b = call("POST", f"/api/sales/consultations/{cid}/move", seller2, {"slotId": free[1]["SlotId"]})
            step("the salesperson moves it to another of the doctor's times", s == 200, b)
            s, b = call("GET", f"/api/sales/patients/{pid}", seller2)
            step("and the page shows the new time", free[1]["StartTime"] in next(a["startsAt"] for a in b["data"]["consultations"] if a["id"] == cid), b["data"]["consultations"])
        s, b = call("POST", f"/api/admin/consultations/{cid}/cancel", admin, {"reason": "Test: sales and coach journey"})
        step("admin cancels it", s == 200, b)
        # 4 Dec 2026: the first consultation is booked by hand whatever is open (the report sent above waits for its
        # review, and nothing was paid for it): the answer says what is open, never "not yet"
        s, b = call("GET", f"/api/sales/patients/{pid}/slots?date={day}", seller2)
        notes = " ".join(b["data"].get("notes") or []) if s == 200 else ""
        step("a first consultation can be booked before the review and the payment, and the page says what is open",
             s == 200 and b["data"]["why"] is None and b["data"]["first"] is True and "not been reviewed" in notes and "not paid" in notes, b)
        s, b = call("POST", f"/api/sales/patients/{pid}/consultations", seller2, {"slotId": free[0]["SlotId"]})
        step("the salesperson books it, and the answer says what is still open",
             s == 200 and "not been reviewed" in (b or {}).get("message", "") and "not paid" in b["message"], b)
        held = b["data"]["appointmentId"]
        s, b = call("GET", f"/api/sales/patients/{pid}/slots?date={day}", seller2)
        step("one consultation at a time: the next answer is to change its time", s == 200 and "already booked" in (b["data"]["why"] or ""), b)
        # 3 Dec 2026: a follow-up opens 25 days after the last consultation; an admin may still book earlier
        call("GET", f"/api/video/appointments/{held}/join", doctor)
        s, b = call("POST", f"/api/video/appointments/{held}/end", doctor)
        step("the doctor holds it and ends it", s == 200, b)
        step("after the call the lead's page says not recorded (the patient never joined)", rec(held) == "NOT_RECORDED")
        opens_on = (date.fromisoformat(day) + timedelta(days=25)).isoformat()
        step("admin's sheet says the next one opens 25 days after it", sheet().get("followUpFrom") == opens_on, sheet().get("followUpFrom"))
        s, b = call("GET", f"/api/sales/patients/{pid}/slots?date={day}", seller2)
        step("the salesperson is told in words when the next one can be booked, with no earlier times",
             s == 200 and "can be booked from" in (b["data"]["why"] or "") and b["data"]["opensOn"] == opens_on and b["data"]["slots"] == [], b)
        if len(free) > 1:
            s, b = call("POST", f"/api/sales/patients/{pid}/consultations", seller2, {"slotId": free[1]["SlotId"]})
            step("and cannot book one earlier", s == 409 and "can be booked from" in (b or {}).get("message", ""), b)
            s, b = call("POST", f"/api/admin/medicine/patients/{pid}/consultations", admin, {"slotId": free[1]["SlotId"]})
            step("an admin still can (side effects are seen through the coach)", s == 200, b)
            call("POST", f"/api/admin/consultations/{b['data']['appointmentId']}/cancel", admin, {"reason": "Test: the 25-day rule"})

    # 4 Dec 2026: the review is decided where the patient is (the same decision as on Reviews), and the lead's page says so
    s, b = call("POST", f"/api/admin/reviews/{pid}", admin, {"decision": "APPROVED"})
    step("admin approves the report", s == 200, b)
    got = next((r for r in call("GET", f"/api/sales/patients/{pid}", admin)[1]["data"]["reports"] if str(r["id"]) == rep), {})
    step("and the lead's page shows it approved", got.get("reviewStatus") == "APPROVED", got)

    # ---------------------------------------------------------------- the range report (3 Dec 2026 call)
    s, b = call("GET", f"/api/sales/patients/{pid}/range-report", seller2)
    step("the salesperson opens the range report form: the markers and the plans",
         s == 200 and len(b["data"]["markers"]) >= 40 and b["data"]["plans"], b)
    rr_plan = b["data"]["plans"][0]["id"]
    s, b = call("GET", f"/api/sales/patients/{pid}/range-report", seller)
    step("another salesperson cannot", s == 404, b)
    values = [{"code": c, "name": "", "value": v, "unit": "", "low": None, "high": None} for c, v in
              {"HBA1C": 5.9, "FBS": 104, "INSULIN": 18.6, "TG": 186, "HDL": 39, "LDL": 136, "TC": 212, "TSH": 3.1, "SGPT": 48}.items()]
    form = {"age": 38, "heightCm": 162, "weightKg": 84, "planId": rr_plan, "medicineId": None}
    s, b = call("POST", f"/api/sales/patients/{pid}/range-report", seller2, {**form, "values": values[:2]})
    step("a report needs at least three values", s == 422, b)
    s, b = call("POST", f"/api/sales/patients/{pid}/range-report", seller2, {**form, "values": values, "medicineId": "Made up|3"})
    step("and takes a medicine only from the packs on the list", s == 422, b)
    s, b = call("GET", f"/api/sales/patients/{pid}/range-report", seller2)
    packs = b["data"]["medicines"]
    step("the medicine packs carry only what a customer is shown: the printed price and theirs",
         packs and all(set(m) == {"id", "name", "months", "doses", "mrpRupees", "priceRupees", "discountPercent"} and m["priceRupees"] < m["mrpRupees"] for m in packs), packs[:2])
    s, b = call("POST", f"/api/sales/patients/{pid}/range-report", seller2, {**form, "values": values})
    step("the report is made", s == 200 and b["data"]["id"], b)
    rid = b["data"]["id"]
    s, b = call("GET", f"/api/range-reports/{rid}", seller2)
    r = b["data"]["report"] if s == 200 else {}
    step("it works out BMI, HOMA-IR and the hidden markers from the values",
         s == 200 and r["patient"]["bmi"] == 32 and any(x["code"] == "HOMA" and x["value"] == "4.8" for x in r["out"])
         and [h["value"] for h in r["hidden"]] == ["4.8", "0.32", "9.18", "37"] and r["possible"] is None, b)
    s, b = call("GET", f"/api/range-reports/{rid}", patient)
    step("the patient cannot open it before it is shared", s == 404, b)
    s, b = call("GET", f"/api/range-reports/{rid}", seller)
    step("nor can another salesperson", s == 404, b)
    s, b = call("POST", f"/api/sales/range-reports/{rid}/send", seller2)
    step("the salesperson shares it", s == 200, b)
    s, b = call("GET", f"/api/range-reports/{rid}", patient)
    step("now the patient opens it, without the staff's fields", s == 200 and b["data"]["canSend"] is False and b["data"]["mobile"] is None, b)
    s, b = call("GET", "/api/range-reports/mine", patient)
    step("and it is the one on their Reports page", s == 200 and b["data"]["id"] == rid, b)
    s, b = call("GET", f"/api/admin/medicine/messages?patientId={pid}", admin)
    step("a WhatsApp message about it is queued or sent", s == 200 and "RANGE_REPORT" in str(b), str(b)[:300])
    s, b = call("GET", f"/api/sales/patients/{pid}/range-report", seller2)
    step("the next report starts from the values confirmed last time", s == 200 and len(b["data"]["values"]) == len(values) and b["data"]["last"]["sent"], b)

    # ---------------------------------------------------------------- access (5 Dec 2026)
    # admins added and removed from the Team page
    s, b = call("POST", "/api/admin/admins", admin, {"fullName": f"Test Admin {RUN}", "mobile": PATIENT})
    step("a patient's number cannot become an admin's", s == 409 and "patient" in b["message"], b)
    s, b = call("POST", "/api/admin/admins", admin, {"fullName": f"Test Admin {RUN}", "mobile": SELLER2})
    step("nor a salesperson's", s == 409 and "salesperson" in b["message"], b)
    s, b = call("POST", "/api/admin/admins", admin, {"fullName": f"Test Admin {RUN}", "mobile": ADMIN2})
    step("admin adds an admin", s == 200 and any(a["mobile"] == ADMIN2 and a["liveOnly"] is False for a in b["data"]), b)
    aid = next(a["id"] for a in b["data"] if a["mobile"] == ADMIN2)
    my_id = next(a["id"] for a in b["data"] if a["you"])
    admin2, _, role = sign_in(ADMIN2)
    step("they sign in as an admin", role == "ADMIN", role)
    s, b = call("DELETE", f"/api/admin/admins/{my_id}", admin)
    step("nobody removes themselves", s == 409, b)
    ok, bad = refused(seller, [("GET", "/api/admin/admins"), ("POST", "/api/admin/admins"), ("PATCH", f"/api/admin/admins/{aid}"),
                               ("DELETE", f"/api/admin/admins/{aid}")])
    step("only an admin reaches the admins", ok, bad)
    # real data only: no test patient, test salesperson or test doctor anywhere they look
    s, b = call("PATCH", f"/api/admin/admins/{aid}", admin, {"liveOnly": True})
    step("admin switches on real data only for the new admin", s == 200 and any(a["id"] == aid and a["liveOnly"] for a in b["data"]), b)
    s, b = call("GET", "/api/sales/patients", admin2)
    step("with real data only, the leads list has no test patient", s == 200 and not any(x["mobile"].startswith("98000") for x in b["data"]),
         [x["mobile"] for x in (b.get("data") or [])][:20])
    s, b = call("GET", "/api/admin/reviews", admin2)
    rows = (b.get("data") or {}).get("waiting", []) + (b.get("data") or {}).get("decided", []) + (b.get("data") or {}).get("awaitingLab", [])
    step("nor the reviews list", s == 200 and not any(str(r["mobile"]).startswith("98000") for r in rows), [r["mobile"] for r in rows][:20])
    s, b = call("GET", "/api/admin/salespeople", admin2)
    step("nor the sales team", s == 200 and not any(str(p["mobile"] or "").startswith("98000") or p["id"] in (sid, sid2) for p in b["data"]),
         [(p["fullName"], p["mobile"]) for p in (b.get("data") or [])][:20])
    s, b = call("GET", f"/api/admin/medicine/patients/{pid}", admin2)
    step("a test patient asked for by id is not found", s == 404, b)
    s, b = call("GET", f"/api/sales/patients/{pid}", admin2)
    step("nor in the sales panel", s == 404, b)
    s, b = call("GET", f"/api/sales/patients?q={PATIENT}", admin)
    step("an admin without real data only still sees them", s == 200 and any(x["id"] == str(pid) for x in b["data"]), b)
    s, b = call("DELETE", f"/api/admin/admins/{aid}", admin)
    step("admin removes the new admin", s == 200 and not any(a["id"] == aid for a in b["data"]), b)
    s, b = call("GET", "/api/admin/admins", admin2)
    step("their session ends at once", s == 401, b)
    # the sales lead: every lead, and gives a lead to another salesperson; a plain salesperson cannot
    s, b = call("GET", "/api/sales/team", seller)
    step("a plain salesperson has no team list", s == 403, b)
    s, b = call("PATCH", f"/api/sales/patients/{oid}/salesperson", seller, {"salespersonId": sid})
    step("and cannot give a lead to anyone", s == 403, b)
    s, b = call("PATCH", f"/api/admin/salespeople/{sid2}", admin, {"manager": True})
    step("admin makes the second salesperson a sales lead", s == 200 and next(p for p in b["data"] if p["id"] == sid2)["manager"] is True, b)
    s, b = call("GET", "/api/sales/me", seller2)
    step("the sales lead's panel shows every lead", s == 200 and b["data"]["admin"] is True, b)
    s, b = call("GET", f"/api/sales/patients?q={OTHER}", seller2)
    step("including a lead that is not theirs", s == 200 and any(x["id"] == str(oid) for x in b["data"]), b)
    was_other = next(x["salespersonId"] for x in b["data"] if x["id"] == str(oid))
    s, b = call("GET", "/api/sales/team", seller2)
    step("they read the sales team", s == 200 and any(p["id"] == sid for p in b["data"]), b)
    s, b = call("PATCH", f"/api/sales/patients/{oid}/salesperson", seller2, {"salespersonId": sid})
    step("and give that lead to another salesperson", s == 200 and b["data"]["salespersonId"] == sid, b)
    s, b = call("GET", f"/api/sales/patients/{oid}", seller)
    step("who now has it", s == 200, b)
    s, b = call("PATCH", f"/api/sales/patients/{oid}/salesperson", seller2, {"salespersonId": was_other})
    step("the lead goes back to whoever had it", s == 200 and b["data"]["salespersonId"] == was_other, b)
    s, b = call("PATCH", f"/api/admin/salespeople/{sid2}", admin, {"manager": False})
    step("and the sales lead is a plain salesperson again", s == 200 and next(p for p in b["data"] if p["id"] == sid2)["manager"] is False, b)
    if was_other != sid2:
        s, b = call("GET", f"/api/sales/patients/{oid}", seller2)
        step("who no longer reaches that lead", s == 404, b)
    # a test patient is offered only the test doctors' times (TEST_MOBILES lists the seeded doctors 90000000..)
    slot_day = (datetime.now(IST) + timedelta(days=1)).date().isoformat()
    docs = call("GET", "/api/admin/doctors", admin)[1]["data"]
    test_doc = lambda d: str(d["mobile"]).startswith("90000000")
    s, b = call("GET", f"/api/sales/patients/{oid}/slots?date={slot_day}", admin)
    offered = {d["id"] for d in (b.get("data") or {}).get("doctors", [])}
    step("a test patient is offered only test doctors", s == 200 and offered and offered <= {str(d["id"]) for d in docs if test_doc(d)}, b)
    own = {x["SlotId"] for x in call("GET", f"/api/schedule/available-slots?date={slot_day}", other)[1]["data"]}
    real_times = {x["SlotId"] for d in docs if d["active"] and not test_doc(d)
                  for x in call("GET", f"/api/schedule/slots/{d['id']}/{slot_day}")[1]["data"] if x["Status"] == "Available"}
    step("and their own booking page has none of a real doctor's times", not (own & real_times), sorted(own & real_times)[:10])
    # off the dashboards: a team member who signed up to try the product leaves every staff screen, and comes back
    owner = sheet()["patient"]["salespersonId"]
    s, b = call("POST", f"/api/admin/patients/{pid}/hide", seller)
    step("a salesperson cannot take anyone off the dashboards", s == 403, b)
    s, b = call("POST", f"/api/admin/patients/{pid}/hide", admin)
    step("admin takes the test patient off the dashboards", s == 200, b)
    s, b = call("GET", "/api/sales/patients", seller)
    step("their salesperson's list no longer has them", s == 200 and not any(x["id"] == str(pid) for x in b["data"]), b)
    s, b = call("GET", f"/api/sales/patients?q={PATIENT}", admin)
    step("nor admin's lead list", s == 200 and not any(x["id"] == str(pid) for x in b["data"]), b)
    s, b = call("GET", f"/api/sales/patients/{pid}", admin)
    step("the lead by id is not found", s == 404, b)
    s, b = call("GET", f"/api/admin/medicine/patients/{pid}", admin)
    step("nor the patient's sheet", s == 404, b)
    s, b = call("GET", "/api/admin/hidden", admin)
    step("admin's list of hidden people has them, with when", s == 200 and any(x["id"] == str(pid) and x["mobile"] == PATIENT and x["hiddenAt"]
                                                                              for x in b["data"]), b)
    s, b = call("GET", "/api/auth/me", patient)
    step("the patient still uses their own app", s == 200, b)
    s, b = call("DELETE", f"/api/admin/patients/{pid}/hide", admin)
    step("admin brings them back", s == 200 and not any(x["id"] == str(pid) for x in call("GET", "/api/admin/hidden", admin)[1]["data"]), b)
    s, b = call("GET", f"/api/sales/patients?q={PATIENT}", admin)
    step("they are on admin's lead list again, with no salesperson", s == 200 and any(x["id"] == str(pid) and x["salespersonId"] is None
                                                                                      for x in b["data"]), b)
    s, b = call("PATCH", f"/api/admin/medicine/patients/{pid}/salesperson", admin, {"salespersonId": owner})
    step("and go back to their salesperson", s == 200 and sheet()["patient"]["salespersonId"] == owner, b)

    # ---------------------------------------------------------------- off the team: signed out at once
    s, b = call("PATCH", f"/api/admin/salespeople/{sid}", admin, {"active": False})
    step("admin takes the first salesperson off the team", s == 200, b)
    s, b = call("GET", "/api/sales/me", seller)
    step("their session ends at once", s == 401, b)
    token, _, _ = sign_in(SELLER)
    s, b = call("GET", "/api/sales/patients", token)
    step("and a new sign-in opens nothing", s == 403, b)

    # ---------------------------------------------------------------- tidy
    call("PATCH", f"/api/admin/plans/{plan['id']}", admin, {"maxDiscountPercent": was})
    call("PATCH", f"/api/admin/salespeople/{sid2}", admin, {"active": False})
    call("DELETE", f"/api/admin/medicine/patients/{pid}/doctors/{doctor_id}", admin)
    print(f"\n{passed} steps passed. Test patient {PATIENT} (id {pid}), salespeople {SELLER} and {SELLER2}, coach {COACH}.")


if __name__ == "__main__":
    main()
