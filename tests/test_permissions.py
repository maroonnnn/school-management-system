"""
Permission checks for the role changes of 2026-12-03 (run against the demo database right after database/rebuild.ps1):
no administrative-staff role, a ministry that sees directorate indicators only, accounts created by the directorate only,
the deputy's delegation, requests from the directorate to the ministry, and the first-student scholarship record.

    python tests/test_permissions.py        (backend on :5000)
"""
import json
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
s, j = call(m, "/users", "POST", {"role": "DIRECTORATE_ADMIN", "username": "mindir1", "password": "Test@12345", "fullName": "مسؤول مديرية جديد", "directorateId": 1})
check("ministry creates a directorate account", s == 201)
if s == 201:
    check("ministry disables a directorate account", call(m, "/users/%s/active" % j["data"]["id"], "PATCH", {"isActive": False})[0] == 200)
_, lst = call(d1, "/users")
pid = next(r["id"] for r in lst["data"] if r["role"] == "SCHOOL_PRINCIPAL")
check("ministry cannot disable a principal", call(m, "/users/%s/active" % pid, "PATCH", {"isActive": False})[0] == 404)
check("ministry has no scholarship access", call(m, "/scholarships/top?examYear=2026")[0] == 403)
check("ministry has no school-requests report", call(m, "/reports/requests")[0] == 403)
s, j = call(m, "/dashboard/indicators?from=2026-11-01&to=2026-11-20")
check("ministry indicators: directorates yes, schools no", s == 200 and len(j["data"]["directorates"]) == 2 and j["data"]["schools"] == [])
s, j = call(m, "/reports/central?from=2026-11-01&to=2026-11-20")
check("ministry central report: no schools", s == 200 and j["data"]["schools"] == [] and len(j["data"]["directorates"]) == 2)
check("directorate still sees its schools", len(call(d1, "/dashboard/indicators?from=2026-11-01&to=2026-11-20")[1]["data"]["schools"]) == 5)

# -- only the directorate creates accounts (principal, deputy, supervisor, teacher)
check("principal cannot list accounts", call(p1, "/users")[0] == 403)
check("principal cannot create accounts", call(p1, "/users", "POST", {"role": "SCHOOL_DEPUTY", "username": "newdep1", "password": "Test@12345", "fullName": "x"})[0] == 403)
s, j = call(d1, "/users", "POST", {"role": "SCHOOL_DEPUTY", "username": "newdep1", "password": "Test@12345", "fullName": "نائب جديد", "schoolId": 1})
check("directorate creates a deputy", s == 201)
check("directorate cannot create a staff account", call(d1, "/users", "POST", {"role": "SCHOOL_STAFF", "username": "newstaff1", "password": "Test@12345", "fullName": "x", "schoolId": 1})[0] == 403)
check("directorate cannot create for another directorate's school", call(d1, "/users", "POST", {"role": "SCHOOL_DEPUTY", "username": "newdep2", "password": "Test@12345", "fullName": "x", "schoolId": 6})[0] == 403)
check("directorate cannot create another directorate account", call(d1, "/users", "POST", {"role": "DIRECTORATE_ADMIN", "username": "newdir1", "password": "Test@12345", "fullName": "x", "schoolId": 1})[0] == 403)
s, j = call(d1, "/users/linkable-employees?schoolId=1")
check("linkable employees of a school", s == 200 and len(j["data"]) > 0)
teacher = next((e for e in j["data"] if e["position_type"] == "TEACHER"), None)
check("teacher account needs a teacher file", call(d1, "/users", "POST", {"role": "TEACHER", "username": "newteach1", "password": "Test@12345", "fullName": "x", "schoolId": 1})[0] == 400)
if teacher:
    check("directorate creates a teacher account", call(d1, "/users", "POST", {"role": "TEACHER", "username": "newteach1", "password": "Test@12345", "employeeId": teacher["id"], "schoolId": 1})[0] == 201)
check("new account can log in", tok("newdep1", "Test@12345") is not None)

# -- deputy: no attendance alerts, delegated manual attendance
check("deputy has no attendance alerts", call(dep1, "/analytics/alerts")[0] == 403)
check("principal still has attendance alerts", call(p1, "/analytics/alerts")[0] == 200)
s, j = call(p3, "/attendance/daily?date=2026-11-26")
ea = j["data"]["rows"][0]["employee_assignment_id"]
manual = {"employeeAssignmentId": ea, "eventType": "IN", "date": "2026-11-26", "time": "03:17", "reason": "اختبار صلاحيات"}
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

# -- scholarship: the directorate records the first student of each school
s, j = call(d1, "/scholarships/top?examYear=2026")
sch = next(x for x in j["data"]["schools"] if x["bacStudents"] > 0)
check("scholarship: one school with a baccalaureate class in Damascus", len([x for x in j["data"]["schools"]]) == 1 and sch["top"] is not None)
s, j = call(d1, f"/scholarships/candidates?schoolId={sch['schoolId']}")
check("candidates are the grade-12 students", s == 200 and len(j["data"]) == 50)
cand = j["data"][3]
check("directorate records the first student", call(d1, "/scholarships/top", "PUT", {"examYear": 2026, "schoolId": sch["schoolId"], "studentId": cand["id"], "totalScore": 2399, "maxScore": 2400})[0] == 200)
top = call(d1, "/scholarships/top?examYear=2026")[1]["data"]["schools"][0]["top"]
check("only the recorded student is listed", top["studentId"] == int(cand["id"]) and top["total"] == 2399)
check("total above the maximum is refused", call(d1, "/scholarships/top", "PUT", {"examYear": 2026, "schoolId": sch["schoolId"], "studentId": cand["id"], "totalScore": 3000, "maxScore": 2400})[0] == 400)
check("other directorate cannot record for this school", call(d2, "/scholarships/top", "PUT", {"examYear": 2026, "schoolId": sch["schoolId"], "studentId": cand["id"], "totalScore": 1000})[0] == 403)
check("student of another school is refused", call(d1, "/scholarships/top", "PUT", {"examYear": 2026, "schoolId": sch["schoolId"], "studentId": 1, "totalScore": 1000})[0] == 400)
check("principal has no scholarship access", call(p1, "/scholarships/top?examYear=2026")[0] == 403)
check("xlsx export", call(d1, "/scholarships/top?examYear=2026&format=xlsx")[0] == 200)

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
