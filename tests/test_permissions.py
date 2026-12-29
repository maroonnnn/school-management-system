"""
Permission checks for the role changes of 2026-12-03 (run against the demo database right after database/rebuild.ps1):
no administrative-staff role, a ministry that sees directorate indicators only, accounts created by the directorate only,
the deputy's delegation, requests from the directorate to the ministry, and the first-student scholarship record.

    python tests/test_permissions.py        (backend on :5000)
"""
import json
import time
import sys
import urllib.error
import urllib.request

BASE = "http://localhost:5000/api"
passed = failed = 0


def tok(username, password="Test@1234"):
    try:
        r = urllib.request.Request(BASE + "/auth/login", json.dumps({"username": username, "password": password}).encode(), {"Content-Type": "application/json"})
        d = json.load(urllib.request.urlopen(r))
        return d.get("token") or d["data"]["token"]
    except urllib.error.HTTPError:
        return None


def call(t, path, method="GET", body=None):
    r = urllib.request.Request(BASE + path, json.dumps(body).encode() if body is not None else None,
                               {"Authorization": "Bearer " + str(t), "Content-Type": "application/json"}, method=method)
    try:
        x = urllib.request.urlopen(r)
        return x.status, (json.load(x) if "json" in x.headers.get("Content-Type", "") else x.read())
    except urllib.error.HTTPError as e:
        try: return e.code, json.load(e)
        except Exception: return e.code, None


def check(name, cond):
    global passed, failed
    if cond: passed += 1
    else:
        failed += 1
        print("FAIL:", name)


m, d1, d2 = tok("ministry.admin"), tok("directorate.admin"), tok("directorate2.admin")
p1, p3, dep1, dep3, sup1, t1 = tok("principal1"), tok("principal3"), tok("deputy1"), tok("deputy3"), tok("supervisor1"), tok("t1006")

# -- the administrative-staff role is gone
RUN = str(int(time.time()))[-5:]   # new usernames / times each run: the script can be run again without a rebuild

check("staff1 cannot log in", tok("staff1") is None)

# -- ministry: directorate indicators only
check("ministry cannot add a school", call(m, "/schools", "POST", {"name": "x", "stage": 2, "directorateId": 1})[0] == 403)
check("ministry has no school ranking", call(m, "/analytics/performance?month=2026-10")[0] == 403)
check("ministry has no attendance alerts", call(m, "/analytics/alerts")[0] == 403)
s, j = call(m, "/users")
check("ministry lists directorate accounts only", s == 200 and j["data"] and all(r["role"] == "DIRECTORATE_ADMIN" for r in j["data"]))
check("ministry cannot create a school account", call(m, "/users", "POST", {"role": "SCHOOL_PRINCIPAL", "username": "minp1", "password": "Test@12345", "fullName": "x", "schoolId": 1})[0] == 403)
check("ministry directorate account needs a directorate", call(m, "/users", "POST", {"role": "DIRECTORATE_ADMIN", "username": "mind0", "password": "Test@12345", "fullName": "x"})[0] == 400)
check("ministry cannot link employees", call(m, "/users/linkable-employees?schoolId=1")[0] == 403)
s, j = call(m, "/users", "POST", {"role": "DIRECTORATE_ADMIN", "username": f"mindir1_{RUN}", "password": "Test@12345", "fullName": "مسؤول مديرية جديد", "directorateId": 1, "directorateTitle": "DEPUTY_DIRECTOR"})
check("ministry creates a directorate account", s == 201)
if s == 201:
    check("ministry disables a directorate account", call(m, "/users/%s/active" % j["data"]["id"], "PATCH", {"isActive": False})[0] == 200)
_, lst = call(d1, "/users")
pid = next(r["id"] for r in lst["data"] if r["role"] == "SCHOOL_PRINCIPAL")
check("ministry cannot disable a principal", call(m, "/users/%s/active" % pid, "PATCH", {"isActive": False})[0] == 404)
check("ministry has no scholarship names", call(m, "/scholarships/results?examYear=2026")[0] == 403)
check("ministry sees scholarship counts", call(m, "/scholarships/summary?examYear=2026")[0] == 200)
check("ministry has no school-requests report", call(m, "/reports/requests")[0] == 403)
s, j = call(m, "/dashboard/indicators?from=2026-11-01&to=2026-11-20")
check("ministry indicators: directorates yes, schools no", s == 200 and len(j["data"]["directorates"]) == 2 and j["data"]["schools"] == [])
s, j = call(m, "/reports/central?from=2026-11-01&to=2026-11-20")
check("ministry central report: no schools", s == 200 and j["data"]["schools"] == [] and len(j["data"]["directorates"]) == 2)
check("directorate still sees its schools", len(call(d1, "/dashboard/indicators?from=2026-11-01&to=2026-11-20")[1]["data"]["schools"]) == 5)

# -- only the directorate creates accounts (principal, deputy, supervisor, teacher)
check("principal cannot list accounts", call(p1, "/users")[0] == 403)
check("principal cannot create accounts", call(p1, "/users", "POST", {"role": "SCHOOL_DEPUTY", "username": f"newdep1_{RUN}", "password": "Test@12345", "fullName": "x"})[0] == 403)
s, j = call(d1, "/users", "POST", {"role": "SCHOOL_DEPUTY", "username": f"newdep1_{RUN}", "password": "Test@12345", "fullName": "نائب جديد", "schoolId": 1})
check("directorate creates a deputy", s == 201)
check("directorate cannot create a staff account", call(d1, "/users", "POST", {"role": "SCHOOL_STAFF", "username": "newstaff1", "password": "Test@12345", "fullName": "x", "schoolId": 1})[0] == 403)
check("directorate cannot create for another directorate's school", call(d1, "/users", "POST", {"role": "SCHOOL_DEPUTY", "username": "newdep2", "password": "Test@12345", "fullName": "x", "schoolId": 6})[0] == 403)
check("directorate cannot create another directorate account", call(d1, "/users", "POST", {"role": "DIRECTORATE_ADMIN", "username": "newdir1", "password": "Test@12345", "fullName": "x", "schoolId": 1})[0] == 403)
s, j = call(d1, "/users/linkable-employees?schoolId=1")
check("linkable employees of a school", s == 200 and len(j["data"]) > 0)
teacher = next((e for e in j["data"] if e["position_type"] == "TEACHER"), None)
check("teacher account needs a teacher file", call(d1, "/users", "POST", {"role": "TEACHER", "username": f"newteach1_{RUN}", "password": "Test@12345", "fullName": "x", "schoolId": 1})[0] == 400)
if teacher:
    check("directorate creates a teacher account", call(d1, "/users", "POST", {"role": "TEACHER", "username": f"newteach1_{RUN}", "password": "Test@12345", "employeeId": teacher["id"], "schoolId": 1})[0] == 201)
check("new account can log in", tok(f"newdep1_{RUN}", "Test@12345") is not None)

# -- deputy: no attendance alerts, delegated manual attendance
check("deputy has no attendance alerts", call(dep1, "/analytics/alerts")[0] == 403)
check("principal still has attendance alerts", call(p1, "/analytics/alerts")[0] == 200)
s, j = call(p3, "/attendance/daily?date=2026-11-26")
ea = j["data"]["rows"][0]["employee_assignment_id"]
manual = {"employeeAssignmentId": ea, "eventType": "IN", "date": "2026-11-26", "time": f"{2 + int(RUN) % 6:02d}:{int(RUN) % 60:02d}", "reason": "اختبار صلاحيات"}
check("deputy without delegation cannot enter attendance", call(dep3, "/attendance/events/manual", "POST", manual)[0] == 403)
s, j = call(dep3, "/delegation")
check("deputy sees he is not delegated", s == 200 and j["data"]["authorized"] is False)
check("deputy cannot change the delegation", call(dep3, "/delegation", "PUT", {"authorized": True})[0] == 403)
check("principal delegates the deputy", call(p3, "/delegation", "PUT", {"authorized": True})[0] == 200)
check("delegated deputy enters attendance", call(dep3, "/attendance/events/manual", "POST", manual)[0] in (200, 201))
check("delegated deputy records an outage", call(dep3, "/attendance/outages", "POST", {"date": "2026-11-26", "from": "07:30", "to": "08:30", "type": "POWER", "notes": "اختبار"})[0] in (200, 201, 400))
check("principal revokes the delegation", call(p3, "/delegation", "PUT", {"authorized": False})[0] == 200)
check("revoked deputy cannot enter attendance", call(dep3, "/attendance/events/manual", "POST", {**manual, "time": "07:55"})[0] == 403)
check("deputy cannot export attendance", call(dep3, "/attendance/export?month=2026-11")[0] == 403)
check("supervisor has no kiosk", call(sup1, "/face/challenges?count=1")[0] == 403)
check("deputy can use the kiosk", call(dep1, "/face/challenges?count=1")[0] == 200)

# -- directorate requests to the ministry
s, j = call(d1, "/ministry-requests", "POST", {"requestType": "BUDGET", "title": "اعتماد صيانة", "description": "وصف", "severity": 4})
check("directorate creates a request", s == 201)
rid = j["data"]["id"]
check("ministry cannot see a draft", call(m, f"/ministry-requests/{rid}")[0] == 404)
check("ministry cannot create a request", call(m, "/ministry-requests", "POST", {"requestType": "BUDGET", "title": "x", "description": "y"})[0] == 403)
check("school cannot use ministry requests", call(p1, "/ministry-requests")[0] == 403)
check("other directorate cannot see it", call(d2, f"/ministry-requests/{rid}")[0] == 404)
check("directorate submits", call(d1, f"/ministry-requests/{rid}/actions/submit", "POST", {})[0] == 200)
check("directorate cannot approve", call(d1, f"/ministry-requests/{rid}/actions/approve", "POST", {})[0] == 403)
check("ministry sees the submitted request", any(str(x["id"]) == str(rid) for x in call(m, "/ministry-requests")[1]["data"]))
check("ministry cannot reject without a reason", call(m, f"/ministry-requests/{rid}/actions/reject", "POST", {})[0] == 400)
check("ministry returns for clarification", call(m, f"/ministry-requests/{rid}/actions/return", "POST", {"note": "أرفقوا الكشف"})[0] == 200)
check("directorate replies", call(d1, f"/ministry-requests/{rid}/actions/reply", "POST", {"note": "مرفق"})[0] == 200)
check("ministry approves", call(m, f"/ministry-requests/{rid}/actions/approve", "POST", {})[0] == 200)
check("ministry completes", call(m, f"/ministry-requests/{rid}/actions/complete", "POST", {})[0] == 200)
check("ministry cannot close", call(m, f"/ministry-requests/{rid}/actions/confirm", "POST", {})[0] == 403)
check("directorate closes", call(d1, f"/ministry-requests/{rid}/actions/confirm", "POST", {})[0] == 200)
check("comment works", call(d1, f"/ministry-requests/{rid}/comments", "POST", {"body": "شكراً"})[0] == 201)
check("ministry got notifications", any("MIN-" in n["title"] or "الطلب" in n["title"] for n in call(m, "/notifications")[1]["data"]["items"]))
check("directorate got notifications", len(call(d1, "/notifications")[1]["data"]["items"]) > 0)

# -- scholarship: the directorate uploads the marks; students at or above the threshold are the top students
s, j = call(d1, "/scholarships/results?examYear=2026")
sch = next(x for x in j["data"]["schools"] if x["bacStudents"] > 0)
check("scholarship: one school with a baccalaureate class in Damascus", len(j["data"]["schools"]) == 1 and sch["top"] is not None)
check("top students are at or above the threshold", all(m["percent"] >= j["data"]["minPercent"] for m in j["data"]["above"]))
s, c = call(d1, f"/scholarships/candidates?schoolId={sch['schoolId']}")
check("candidates are the grade-12 students", s == 200 and len(c["data"]) == 50)
cand = c["data"][3]
check("directorate records one mark", call(d1, "/scholarships/result", "PUT", {"examYear": 2026, "studentId": cand["id"], "totalScore": 2399, "maxScore": 2400})[0] == 200)
check("that student is now ranked first (ties share the rank)", any(x["studentId"] == int(cand["id"]) and x["rank"] == 1 for x in call(d1, "/scholarships/results?examYear=2026")[1]["data"]["above"]))
check("total above the maximum is refused", call(d1, "/scholarships/result", "PUT", {"examYear": 2026, "studentId": cand["id"], "totalScore": 3000, "maxScore": 2400})[0] == 400)
check("other directorate cannot record this student", call(d2, "/scholarships/result", "PUT", {"examYear": 2026, "studentId": cand["id"], "totalScore": 1000})[0] == 400)
check("principal has no scholarship access", call(p1, "/scholarships/results?examYear=2026")[0] == 403)
check("xlsx export", call(d1, "/scholarships/results?examYear=2026&format=xlsx")[0] == 200)
check("xlsx template", call(d1, "/scholarships/template?examYear=2026")[0] == 200)

# -- staff: only the directorate appoints teachers and administrative staff; the principal edits details only
staff = {"fullName": "اختبار صلاحية", "position": "ADMINISTRATIVE", "confirmDuplicate": True}
check("principal cannot add staff", call(p1, "/employees", "POST", staff)[0] == 403)
check("principal cannot add a teacher", call(p1, "/employees", "POST", {**staff, "position": "TEACHER"})[0] == 403)
check("other directorate cannot add staff to this school", call(d2, "/employees", "POST", {**staff, "schoolId": 1})[0] == 403)

# -- job titles inside the directorate (2026-12-04): the director refers requests, the department heads handle only theirs
check("directorate account needs a title", call(m, "/users", "POST", {"role": "DIRECTORATE_ADMIN", "username": "mint1", "password": "Test@12345", "fullName": "x", "directorateId": 1})[0] == 400)
check("unknown title is refused", call(m, "/users", "POST", {"role": "DIRECTORATE_ADMIN", "username": "mint2", "password": "Test@12345", "fullName": "x", "directorateId": 1, "directorateTitle": "KING"})[0] == 400)
check("ministry creates a department head", call(m, "/users", "POST", {"role": "DIRECTORATE_ADMIN", "username": f"mint3_{RUN}", "password": "Test@12345", "fullName": "رئيس دائرة", "directorateId": 1, "directorateTitle": "BUILDINGS"})[0] == 201)
s_, j = call(m, "/users")
check("the list shows the titles", s_ == 200 and all(r["directorate_title"] for r in j["data"]))
dd, pl, ad, bu = tok("deputydir1"), tok("planning1"), tok("adminaffairs1"), tok("buildings1")
check("deputy director works like the director", call(dd, "/users")[0] == 200 and call(dd, "/reports/central?from=2026-11-01&to=2026-11-30")[0] == 200)
for who, name in ((pl, "planning"), (ad, "admin affairs"), (bu, "buildings")):
    check(name + " head cannot list accounts", call(who, "/users")[0] == 403)
    check(name + " head cannot open ministry requests", call(who, "/ministry-requests")[0] == 403)
    check(name + " head has no notifications", call(who, "/notifications")[0] == 403)
    check(name + " head cannot write messages", call(who, "/messages", "POST", {"kind": "NOTICE", "subject": "x", "body": "x"})[0] == 403)
check("planning reads the central report and insights", call(pl, "/reports/central?from=2026-11-01&to=2026-11-30")[0] == 200 and call(pl, "/analytics/performance?month=2026-11")[0] == 200)
check("planning has no teacher reports", call(pl, "/reports/teachers?schoolId=1")[0] == 403)
check("admin affairs reads teacher reports", call(ad, "/reports/teachers?schoolId=1")[0] == 200)
check("admin affairs has no central report or insights", call(ad, "/reports/central?from=2026-11-01&to=2026-11-30")[0] == 403 and call(ad, "/analytics/performance?month=2026-11")[0] == 403)
check("buildings has no reports", call(bu, "/reports/central?from=2026-11-01&to=2026-11-30")[0] == 403 and call(bu, "/reports/teachers?schoolId=1")[0] == 403)
all_req = call(d1, "/requests")[1]["data"]
for who, code, name in ((pl, "PLANNING", "planning"), (ad, "ADMIN_AFFAIRS", "admin affairs"), (bu, "BUILDINGS", "buildings")):
    mine = call(who, "/requests")[1]["data"]
    check(name + " head sees only requests referred to his department", all(r["assigned_department"] == code for r in mine) and len(mine) < len(all_req))
    other = next(r for r in all_req if r["assigned_department"] != code)
    check(name + " head cannot open another department's request", call(who, "/requests/%s" % other["id"])[0] == 404)
bmine = call(bu, "/requests")[1]["data"]
check("buildings has referred requests", len(bmine) > 0)
one = next((r for r in bmine if r["status"] not in ("CLOSED", "REJECTED")), bmine[0])
check("a head cannot approve, return or reject", all(call(bu, "/requests/%s/actions/%s" % (one["id"], a), "POST", {"note": "x"})[0] == 403 for a in ("approve", "return", "reject", "review")))
check("a head cannot refer a request", call(bu, "/requests/%s/assign" % one["id"], "PUT", {"department": "PLANNING"})[0] == 403)
check("a head can comment on his request", call(bu, "/requests/%s/comments" % one["id"], "POST", {"body": "تم الكشف على الموقع"})[0] == 201)
check("referral to an unknown department is refused", call(d1, "/requests/%s/assign" % one["id"], "PUT", {"department": "KITCHEN"})[0] == 400)
check("the director refers to a department", call(d1, "/requests/%s/assign" % one["id"], "PUT", {"department": "PLANNING"})[0] == 200)
check("the request moved away from buildings", call(bu, "/requests/%s" % one["id"])[0] == 404 and call(pl, "/requests/%s" % one["id"])[0] == 200)
call(d1, "/requests/%s/assign" % one["id"], "PUT", {"department": "BUILDINGS"})   # put it back, so the script can run again


# ---------------- student promotion (migration 020)
check("teacher has no promotion access", call(t1, "/promotion/school")[0] == 403)
check("supervisor has no promotion access", call(sup1, "/promotion/school")[0] == 403)
check("deputy reads the school results", call(dep1, "/promotion/school")[0] == 200)
check("deputy cannot submit the results", call(dep1, "/promotion/submit", "POST")[0] == 403)
check("ministry cannot open a school's results", call(m, "/promotion/school?schoolId=1")[0] == 403)
s, j = call(m, "/promotion/summary")
check("ministry sees aggregated numbers per directorate only", s == 200 and all("name" in x and "students" not in x for x in j["data"]["directorates"]))
check("other directorate cannot read school 1 results", call(d2, "/promotion/school?schoolId=1")[0] == 403)
check("planning head has no promotion access", call(pl, "/promotion/directorate")[0] == 403)
check("promotion cannot run before the directorate approves", call(p1, "/promotion/execute", "POST", {"plan": []})[0] == 409)
check("an exception needs a reason", call(p1, "/promotion/inputs/1", "PUT", {"override": {"outcome": "PROMOTED", "reason": ""}})[0] in (400, 404))

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
