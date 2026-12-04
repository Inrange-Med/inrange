"""Account deletion (POST /api/patient/account/delete), against the local API (supabase/tests/local) or BASE.
A patient with an address, weight readings and a booked consultation deletes their account: the confirm word
is required, every session ends, personal details go, records the law keeps stay under a tombstone, a care
team task opens, and the same number signs up again as a NEW account. Test users only (mobile 98000...)."""
import random, sys
sys.path.insert(0, __import__("os").path.dirname(__file__))
from medicine_flow_journey import call, one, sign_in, sql, step  # noqa: E402


def main():
    mobile = f"98000{random.randint(10000, 99999)}"
    token, pid = sign_in(mobile)
    sql(f"insert into addresses (user_id, line1, city, pincode) values ({pid}, '1 Test Road', 'Delhi', '110001')")
    # a second address that a kept record points at (a blood test booking): the 4 Dec seed found deletion
    # failed with a foreign key error for every patient who had ever booked a test
    kept = one(f"insert into addresses (user_id, line1, line2, city, pincode, full_name) values ({pid}, '9 Kept Lane', 'Flat 2', 'Delhi', '110002', 'Test Person') returning id")
    sql(f"insert into lab_bookings (user_id, address_id, lab_package_code) values ({pid}, {kept}, 'TEST')")
    sql(f"insert into weight_logs (user_id, weight_kg) values ({pid}, 90.0)")
    sql(f"update users set full_name = 'Test Person', email = 't@example.com' where id = {pid}")

    s, b = call("POST", "/api/patient/account/delete", token, {"confirm": "nope"})
    step("refused without the confirm word", s == 400, b)
    s, b = call("POST", "/api/patient/account/delete", None, {"confirm": "DELETE"})
    step("refused without a session", s == 401 or (isinstance(b, dict) and b.get("error") in ("NOT_AUTHORISED", "NOT_AUTHENTICATED")), (s, b))

    s, b = call("POST", "/api/patient/account/delete", token, {"confirm": "DELETE"})
    step("deleted", s == 200 and b["data"]["deletedAt"], b)
    row = sql(f"select mobile, full_name, coalesce(email, ''), deleted_at is not null from users where id = {pid}")[0]
    step("identity erased, tombstone number", row == [f"deleted-{pid}", "Deleted account", "", "t"], row)
    step("unreferenced address erased", one(f"select count(*) from addresses where user_id = {pid} and line1 = '1 Test Road'") == "0")
    left = sql(f"select line1, coalesce(line2, ''), coalesce(full_name, ''), pincode from addresses where id = {kept}")[0]
    step("address on a kept record scrubbed, pincode kept", left == ["Address removed", "", "", "110002"], left)
    step("weight log erased", one(f"select count(*) from weight_logs where user_id = {pid}") == "0")
    step("sessions revoked", one(f"select count(*) from auth_sessions where user_id = {pid} and revoked_at is null") == "0")
    step("care team task opened", one(f"select count(*) from ops_tasks where patient_id = {pid} and dedupe_key = 'account-deleted-{pid}'") == "1")
    step("audit logged", one(f"select count(*) from audit_log where patient_id = {pid} and action = 'Account deleted by the patient'") == "1")

    s, b = call("GET", "/api/patient/profile", token)
    step("old token no longer works", s == 401 or (isinstance(b, dict) and b.get("error") in ("NOT_AUTHORISED", "NOT_AUTHENTICATED")), (s, b))

    token2, pid2 = sign_in(mobile)
    step("same number signs up as a new account", pid2 != pid, (pid, pid2))
    s, b = call("POST", "/api/patient/account/delete", token2, {"confirm": "DELETE"})
    step("a second deletion works too", s == 200, b)
    print("account deletion journey: all checks passed")


if __name__ == "__main__":
    main()
