"""
Generates database/seed.sql — Pilot data: 1 ministry, 2 directorates (Damascus, Rif Dimashq), 8 schools.
Deterministic (fixed random seed). Run:  python database/generate_seed.py [YYYY-MM-DD]   (or use database/rebuild.ps1)
All test users share the password: Test@1234
"""
import random
import sys
from datetime import date, datetime, time, timedelta
from pathlib import Path

random.seed(2026)
OUT = Path(__file__).with_name("seed.sql")
PWD_HASH = "$2b$10$SAKUlO8Oz4TTGlHoKAhODOV6ol.mZx4rI7KLzszf7sSfowAnTAJmq"  # Test@1234


def _last_working_day(d: date) -> date:
    d -= timedelta(days=1)
    while d.weekday() not in (6, 0, 1, 2, 3):  # Sun..Thu
        d -= timedelta(days=1)
    return d


# Last day with attendance data. Default: the last working day before today, so a rebuild right before the
# discussion always gives "fresh" data. Override: python generate_seed.py 2026-12-10
TODAY = date.fromisoformat(sys.argv[1]) if len(sys.argv) > 1 else _last_working_day(date.today())
YEAR_START = date(2026, 9, 1)

sql: list[str] = []


def q(v):
    if v is None:
        return "NULL"
    if isinstance(v, bool):
        return "TRUE" if v else "FALSE"
    if isinstance(v, (int, float)):
        return str(v)
    return "'" + str(v).replace("'", "''") + "'"


def insert(table, cols, rows):
    if not rows:
        return
    for i in range(0, len(rows), 500):
        chunk = rows[i:i + 500]
        vals = ",\n".join("(" + ", ".join(q(v) for v in r) + ")" for r in chunk)
        override = " OVERRIDING SYSTEM VALUE" if cols[0] == "id" else ""
        sql.append(f"INSERT INTO {table} ({', '.join(cols)}){override} VALUES\n{vals};")


FIRST_M = ["أحمد", "محمد", "خالد", "عمر", "سامر", "ياسر", "فادي", "حسن", "علي", "مازن", "رامي", "باسل", "وسيم", "نزار", "طارق"]
FIRST_F = ["سارة", "ريم", "لينا", "هبة", "رنا", "دعاء", "منى", "نور", "سلمى", "ديما", "روان", "غادة", "هالة", "لمى", "يارا"]
LAST = ["الخطيب", "الحلبي", "الشامي", "العلي", "النجار", "الحسن", "المصري", "الأحمد", "السيد", "الزعبي", "العمر", "القاسم", "الرفاعي", "الحمصي", "درويش"]


def person():
    first = random.choice(FIRST_M + FIRST_F)
    return f"{first} {random.choice(FIRST_M)} {random.choice(LAST)}"


# ---------------- organisation ----------------
insert("ministries", ["id", "name"], [(1, "وزارة التربية والتعليم")])
insert("directorates", ["id", "ministry_id", "name", "phone"],
       [(1, 1, "مديرية تربية دمشق", "011-2210000"), (2, 1, "مديرية تربية ريف دمشق", "011-5110000")])
SCHOOLS = [  # (id, name, code, area) — stage in SCHOOL_STAGE
    (1, "مدرسة التجربة", "SCH-001", "المزة"),
    (2, "مدرسة ابن خلدون", "SCH-002", "المالكي"),
    (3, "مدرسة الشهيد باسل", "SCH-003", "ركن الدين"),
    (4, "مدرسة دار السلام الابتدائية", "SCH-004", "الميدان"),
    (5, "ثانوية الفيحاء", "SCH-005", "باب توما"),
    (6, "مدرسة دوما الابتدائية", "SCH-006", "دوما"),
    (7, "مدرسة جرمانا الإعدادية", "SCH-007", "جرمانا"),
    (8, "ثانوية التل", "SCH-008", "التل"),
]
SCHOOL_STAGE = {1: 2, 2: 2, 3: 2, 4: 1, 5: 3, 6: 1, 7: 2, 8: 3}  # 1 = حلقة أولى (1-6), 2 = حلقة ثانية (7-9), 3 = حلقة ثالثة (10-12)
SCHOOL_DIR = {1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 2, 7: 2, 8: 2}
DIR_CITY = {1: "دمشق", 2: "ريف دمشق"}
STAGE_GRADES = {1: [(1, "الأول"), (2, "الثاني"), (3, "الثالث"), (4, "الرابع"), (5, "الخامس"), (6, "السادس")],
                2: [(7, "السابع"), (8, "الثامن"), (9, "التاسع")],
                3: [(10, "العاشر"), (11, "الحادي عشر"), (12, "الثاني عشر")]}
SECTION_TRACKS = {"أ": "GENERAL_SCIENTIFIC", "ب": "GENERAL_LITERARY"}  # stage 3 only
insert("schools", ["id", "directorate_id", "name", "school_code", "address", "stage"],
       [(i, SCHOOL_DIR[i], n, c, f"{DIR_CITY[SCHOOL_DIR[i]]} - {a}", SCHOOL_STAGE[i]) for i, n, c, a in SCHOOLS])

insert("roles", ["id", "name", "description"], [
    (1, "MINISTRY_ADMIN", "مسؤول الوزارة"),
    (2, "DIRECTORATE_ADMIN", "مسؤول المديرية"),
    (3, "SCHOOL_PRINCIPAL", "مدير المدرسة"),
    (4, "SCHOOL_DEPUTY", "نائب مدير المدرسة"),
    (6, "TEACHER", "معلم"),
    (7, "SUPERVISOR", "موجّه"),
])

insert("academic_years", ["id", "name", "start_date", "end_date", "is_current"],
       [(1, "2026-2027", YEAR_START, date(2027, 6, 30), True)])

SUBJECTS = [  # (id, name, weekly units per section)
    (1, "اللغة العربية", 5), (2, "الرياضيات", 5), (3, "العلوم", 4), (4, "اللغة الإنكليزية", 4),
    (5, "اللغة الفرنسية", 2), (6, "الاجتماعيات", 3), (7, "التربية الدينية", 2), (8, "المعلوماتية", 2),
    (9, "التربية الرياضية", 2), (10, "التربية الفنية", 1),
]
insert("subjects", ["id", "name"], [(s, n) for s, n, _ in SUBJECTS])
UNITS = {s: u for s, _, u in SUBJECTS}

# teacher templates per school: (specialization label, subjects taught)
TEACHER_TEMPLATES = [
    ("لغة عربية", [1]), ("لغة عربية", [1]), ("رياضيات", [2]), ("رياضيات", [2]),
    ("علوم", [3]), ("علوم", [3]), ("لغة إنكليزية", [4]), ("لغة إنكليزية", [4]),
    ("لغة فرنسية", [5]), ("اجتماعيات", [6]), ("تربية دينية", [7, 10]),
    ("معلوماتية", [8]), ("تربية رياضية", [9]),
]
CONTRACT_SPECS = {"لغة فرنسية", "اجتماعيات", "معلوماتية", "تربية رياضية"}  # وكلاء (~30%)
# Contract teachers shared between two schools: (home school, spec) -> other school they also cover
SHARED_CONTRACT = {(1, "لغة فرنسية"): 2, (3, "معلوماتية"): 4}
DAYS = [1, 2, 3, 4, 5]  # 1 = Sunday ... 5 = Thursday (matches EXTRACT(DOW)+1)
PERIODS = {1: "08:00", 2: "08:45", 3: "09:30", 4: "10:30", 5: "11:15", 6: "12:00"}


def plus45(t):
    h, m = map(int, t.split(":"))
    m += 45
    return f"{h + m // 60:02d}:{m % 60:02d}"


ids = {k: 0 for k in ["emp", "ea", "cls", "sec", "stu", "enr", "ta", "tt", "tp", "user", "ev", "req", "hist"]}


def nid(k):
    ids[k] += 1
    return ids[k]


employees, teacher_profiles, assignments = [], [], []
teacher_profile_by_emp = {}  # emp -> mutable profile list
ea_emp = {}                  # assignment id -> employee id
busy_by_emp = {}             # employee id -> set((day, period)) across ALL schools
shared_waiting = {}          # school_id -> [(emp, spec, subs, name)] contract teachers coming from another school
classes, sections, students, enrollments = [], [], [], []
teaching, timetables, periods, users = [], [], [], []
all_staff = []  # (ea_id, position)
school_users = {}
supervisor_users = {}
section_enrollments = {}  # section_id -> [enrollment ids]

users.append((nid("user"), 1, 1, None, None, "مسؤول الوزارة", "ministry.admin", "ministry@example.test", PWD_HASH, None))
dir_user = nid("user")
users.append((dir_user, 2, None, 1, None, "مسؤول مديرية دمشق", "directorate.admin", "directorate@example.test", PWD_HASH, None))
dir2_user = nid("user")
users.append((dir2_user, 2, None, 2, None, "مسؤول مديرية ريف دمشق", "directorate2.admin", "directorate2@example.test", PWD_HASH, None))
DIR_USER = {1: dir_user, 2: dir2_user}
# directorate job titles: the first account of each directorate is the director; the others are the deputy director and the department heads
DIR_TITLE = {dir_user: "DIRECTOR", dir2_user: "DIRECTOR"}
for _d, _n in ((1, ""), (2, "2")):
    for _title, _uname, _full in (
        ("DEPUTY_DIRECTOR", f"deputydir{_d}", "معاون مدير التربية"),
        ("PLANNING", f"planning{_d}", "رئيس دائرة التخطيط والإحصاء"),
        ("ADMIN_AFFAIRS", f"adminaffairs{_d}", "رئيس دائرة الشؤون الإدارية والكوادر"),
        ("BUILDINGS", f"buildings{_d}", "رئيس دائرة الأبنية والصيانة"),
    ):
        _uid = nid("user")
        users.append((_uid, 2, None, _d, None, f"{_full} — {'دمشق' if _d == 1 else 'ريف دمشق'}", _uname, f"{_uname}@example.test", PWD_HASH, None))
        DIR_TITLE[_uid] = _title

emp_no = 1000
stu_no = 50000
for school_id, _, _, _ in SCHOOLS:
    def add_assignment(e, position):
        ea = nid("ea")
        assignments.append([ea, e, school_id, position,
                            "TEACHING_TIMETABLE" if position == "TEACHER" else "FULL_DAY", None, YEAR_START])
        all_staff.append((ea, position))
        ea_emp[ea] = e
        return ea

    def new_employee(position, spec=None, contract=False):
        global emp_no
        emp_no += 1
        e = nid("emp")
        name = person()
        hire_year = random.randint(2016, 2024) if contract else random.randint(1998, 2022)
        employees.append((e, f"EMP-{emp_no}", name, f"09{random.randint(30000000, 99999999)}",
                          date(hire_year, random.randint(1, 12), 1)))
        if spec:
            prof = [e, spec, "إجازة جامعية", 2026 - hire_year, "CONTRACT" if contract else "PERMANENT", None]
            teacher_profiles.append(prof)
            teacher_profile_by_emp[e] = prof
        busy_by_emp[e] = set()
        return add_assignment(e, position), name, e

    _, principal_name, principal_emp = new_employee("PRINCIPAL")
    _, deputy_name, deputy_emp = new_employee("DEPUTY")
    admin_emps = [new_employee("ADMINISTRATIVE") for _ in range(2)]
    _, sup_name, sup_emp = new_employee("SUPERVISOR")
    teachers = []  # (ea_id, subjects)
    covered_by_other = {spec for (_, spec, _, _) in shared_waiting.get(school_id, [])}
    for spec, subs in TEACHER_TEMPLATES:
        if spec in covered_by_other:
            continue
        ea, t_name, t_emp = new_employee("TEACHER", spec, contract=spec in CONTRACT_SPECS)
        teachers.append((ea, subs))
        users.append((nid("user"), 6, None, None, school_id, t_name, f"t{emp_no}", None, PWD_HASH, t_emp))
        other = SHARED_CONTRACT.get((school_id, spec))
        if other:
            shared_waiting.setdefault(other, []).append((t_emp, spec, subs, t_name))
    # contract teachers from another school get a second assignment here
    for t_emp, spec, subs, _ in shared_waiting.get(school_id, []):
        teachers.append((add_assignment(t_emp, "TEACHER"), subs))

    p_user, d_user = nid("user"), nid("user")
    users += [
        (p_user, 3, None, None, school_id, principal_name, f"principal{school_id}", f"principal{school_id}@example.test", PWD_HASH, principal_emp),
        (d_user, 4, None, None, school_id, deputy_name, f"deputy{school_id}", f"deputy{school_id}@example.test", PWD_HASH, deputy_emp),
        (nid("user"), 7, None, None, school_id, sup_name, f"supervisor{school_id}", f"supervisor{school_id}@example.test", PWD_HASH, sup_emp),
    ]
    school_users[school_id] = (p_user, d_user)
    supervisor_users[school_id] = users[-1][0]

    # classes per stage, sections أ / ب (stage 3: أ علمي، ب أدبي)
    school_sections = []
    stage = SCHOOL_STAGE[school_id]
    for grade, grade_name in STAGE_GRADES[stage]:
        c = nid("cls")
        classes.append((c, school_id, 1, f"الصف {grade_name}", grade))
        for sname in (("أ",) if stage == 1 else ("أ", "ب")):
            s = nid("sec")
            sections.append((s, c, sname, 30, SECTION_TRACKS[sname] if stage == 3 else None))
            school_sections.append(s)
            for _ in range(25):
                stu_no += 1
                st = nid("stu")
                students.append((st, f"STU-{stu_no}", person(), date(2026 - grade - 6, random.randint(1, 12), random.randint(1, 28)),
                                 f"{random.choice(FIRST_M)} {random.choice(LAST)}", f"09{random.randint(30000000, 99999999)}"))
                enr = nid("enr")
                enrollments.append((enr, st, s, YEAR_START))
                section_enrollments.setdefault(s, []).append(enr)

    # teaching assignments: split each subject's sections between its teachers
    for subj_id, units in UNITS.items():
        subj_teachers = [ea for ea, subs in teachers if subj_id in subs]
        for idx, s in enumerate(school_sections):
            ea = subj_teachers[idx * len(subj_teachers) // len(school_sections)]
            teaching.append([nid("ta"), ea, s, subj_id, units, YEAR_START])

    # timetable per section — greedy with retries so no teacher is double-booked
    for s in school_sections:
        tt = nid("tt")
        timetables.append((tt, s, 1, f"برنامج الشعبة {s}", YEAR_START, True))
        lessons = [(ta[0], ta[1]) for ta in teaching if ta[2] == s for _ in range(ta[4])]
        for _attempt in range(500):
            slots = [(d, p) for d in DAYS for p in PERIODS]
            random.shuffle(lessons)
            placed, ok = [], True
            busy_copy = {k: set(v) for k, v in busy_by_emp.items()}
            for ta_id, ea in lessons:
                emp = ea_emp[ea]
                slot = next((sl for sl in slots if sl not in busy_copy[emp]), None)
                if slot is None:
                    ok = False
                    break
                slots.remove(slot)
                busy_copy[emp].add(slot)
                placed.append((ta_id, slot))
            if ok:
                busy_by_emp = busy_copy
                break
        else:
            raise RuntimeError(f"could not schedule section {s}")
        for ta_id, (d, p) in sorted(placed, key=lambda x: x[1]):
            periods.append((nid("tp"), tt, ta_id, s, d, p, PERIODS[p], plus45(PERIODS[p])))

# contract teachers: per-school hours = actual load there; directorate allotment = total (+ maybe 2 spare)
load_by_ea = {}
for ta in teaching:
    load_by_ea[ta[1]] = load_by_ea.get(ta[1], 0) + ta[4]
for a in assignments:
    prof = teacher_profile_by_emp.get(a[1])
    if a[3] == "TEACHER" and prof and prof[4] == "CONTRACT":
        a[5] = load_by_ea.get(a[0], 0)
for prof in teacher_profiles:
    if prof[4] == "CONTRACT":
        prof[5] = sum(a[5] for a in assignments if a[1] == prof[0]) + random.choice([0, 0, 2])

insert("employees", ["id", "employee_number", "full_name", "phone", "hire_date"], employees)
insert("teacher_profiles", ["employee_id", "specialization", "qualification", "years_of_experience", "employment_type", "contract_weekly_hours"], teacher_profiles)
insert("employee_assignments", ["id", "employee_id", "school_id", "position_type", "work_schedule_type", "weekly_quota_units", "start_date"], assignments)
insert("users", ["id", "role_id", "ministry_id", "directorate_id", "school_id", "full_name", "username", "email", "password_hash", "employee_id", "directorate_title"],
       [tuple(u) + (DIR_TITLE.get(u[0]),) for u in users])
insert("classes", ["id", "school_id", "academic_year_id", "name", "grade_level"], classes)
insert("sections", ["id", "class_id", "name", "capacity", "track"], sections)
insert("students", ["id", "student_number", "full_name", "date_of_birth", "guardian_name", "guardian_phone"], students)
insert("student_enrollments", ["id", "student_id", "section_id", "enrollment_date"], enrollments)
insert("teaching_assignments", ["id", "employee_assignment_id", "section_id", "subject_id", "weekly_quota_units", "start_date"], teaching)
insert("timetables", ["id", "section_id", "academic_year_id", "name", "effective_from", "is_approved"], timetables)
insert("timetable_periods", ["id", "timetable_id", "teaching_assignment_id", "section_id", "day_of_week", "period_number", "start_time", "end_time"], periods)

insert("school_deputy_authorizations", ["school_id", "deputy_user_id", "authorized_by"],
       [(sid, d, p) for sid, (p, d) in school_users.items() if sid in (1, 2)])

# ---------------- leaves (FR-SCH-09): 2 teachers per school, 2 past working days each ----------------
work_dates = [TODAY - timedelta(days=i) for i in range(1, 25) if (TODAY - timedelta(days=i)).weekday() in (6, 0, 1, 2, 3)]
LEAVE_KINDS = [("SICK", "إجازة مرضية"), ("OFFICIAL_ASSIGNMENT", "تكليف رسمي: دورة تدريبية بالمديرية")]
leave_rows, on_leave = [], set()  # on_leave: (employee_id, date)
for school_id, _, _, _ in SCHOOLS:
    school_teachers = [a for a in assignments if a[2] == school_id and a[3] == "TEACHER"
                       and teacher_profile_by_emp[a[1]][4] == "PERMANENT"]
    for k, a in enumerate(random.sample(school_teachers, 2)):
        start = random.choice(work_dates[2:])
        end = start + timedelta(days=1) if start.weekday() != 3 else start
        kind, note = LEAVE_KINDS[k]
        leave_rows.append((a[1], kind, start, end, note, school_users[school_id][0]))
        d = start
        while d <= end:
            on_leave.add((a[1], d))
            d += timedelta(days=1)

# ---------------- attendance: every working day since the start of the year (reports + anomaly history) ----------------
contract_eas = {a[0] for a in assignments
                if a[3] == "TEACHER" and a[1] in teacher_profile_by_emp and teacher_profile_by_emp[a[1]][4] == "CONTRACT"}
ta_ea = {ta[0]: ta[1] for ta in teaching}
lesson_slots = {}  # ea -> {day_of_week: [period numbers]}
for p in periods:
    lesson_slots.setdefault(ta_ea[p[2]], {}).setdefault(p[4], []).append(p[5])
# Deliberate anomalies for the AI alerts demo (algorithms/attendanceAnomalies.ts), relative to TODAY:
ea_school = {a[0]: a[2] for a in assignments}
perm_teachers = lambda sid: [a[0] for a in assignments if a[2] == sid and a[3] == "TEACHER" and a[0] not in contract_eas
                              and all(e != a[1] for e, _ in on_leave)]
ANOM_ABSENT_EA = perm_teachers(1)[1]           # ALG-07: absent 4 duty days in a row (no leave)
ANOM_ABSENT_DAYS = set(work_dates[:4])         # the 4 most recent working days before TODAY
ANOM_LATE_EA = next(ea for ea in perm_teachers(2) if 1 in lesson_slots.get(ea, {}).get(3, []))  # teaches period 1 on Tuesday (dow 3) → late every Tuesday, last 5 weeks
ANOM_INC_EA = next(ea for ea, pos in all_staff if pos == "ADMINISTRATIVE" and ea_school[ea] == 4)  # forgets to check out
ANOM_INC_DAYS = {work_dates[1], work_dates[5], work_dates[9]}  # working days spread over ~4 weeks
# ALG-11: the two most recent COMPLETE working weeks (Sun..Thu) get a high absence rate in one school, whatever TODAY is
_sunday = TODAY - timedelta(days=(TODAY.weekday() + 1) % 7)
_last_thursday = _sunday + timedelta(days=4) if TODAY >= _sunday + timedelta(days=4) else _sunday - timedelta(days=3)
SPIKE_SCHOOL, SPIKE_FROM = 3, _last_thursday - timedelta(days=11)

events = []
day = YEAR_START
while day <= TODAY:
    if day.weekday() in (6, 0, 1, 2, 3):  # Sun..Thu (Python: Mon=0)
        dow = (day.weekday() + 1) % 7 + 1  # Sun=1 .. Thu=5
        for ea, pos in all_staff:
            r = random.random()
            absent_p = 0.25 if ea_school[ea] == SPIKE_SCHOOL and day >= SPIKE_FROM else 0.04
            if ea == ANOM_ABSENT_EA and day in ANOM_ABSENT_DAYS:
                continue
            if r < absent_p or (ea_emp.get(ea), day) in on_leave:
                continue  # absent / on leave
            if ea in contract_eas:
                # contract teachers come only on days they teach at this school, around their lessons
                todays = sorted(lesson_slots.get(ea, {}).get(dow, []))
                if not todays:
                    continue
                first = datetime.combine(day, datetime.strptime(PERIODS[todays[0]], "%H:%M").time())
                last = datetime.combine(day, datetime.strptime(plus45(PERIODS[todays[-1]]), "%H:%M").time())
                late_min = random.randint(5, 25) if r < 0.12 else 0
                events.append((ea, "IN", first - timedelta(minutes=random.randint(5, 15) - late_min), "FACE"))
                events.append((ea, "OUT", last + timedelta(minutes=random.randint(2, 10)), "FACE"))
                continue
            anom_late = ea == ANOM_LATE_EA and day.weekday() == 1 and day > TODAY - timedelta(days=35)
            late = r < 0.14 or anom_late
            t_in = datetime.combine(day, datetime.min.time()) + timedelta(
                hours=7, minutes=random.randint(35, 58) + (random.randint(20, 60) if late else 0))
            if anom_late:  # always clearly late (25-45 min after the first lesson) so the weekday pattern is detectable
                t_in = datetime.combine(day, datetime.strptime(PERIODS[min(lesson_slots[ea][3])], "%H:%M").time()) + timedelta(minutes=random.randint(25, 45))
            leave_early = random.random() < 0.05
            # teachers leave after their last lesson (~12:45); admin staff after official hours (13:30)
            out_start = (13 * 60 if pos == "TEACHER" else 13 * 60 + 25) if not leave_early else 11 * 60
            t_out = datetime.combine(day, datetime.min.time()) + timedelta(minutes=out_start + random.randint(0, 35))
            method = "FACE" if random.random() > 0.05 else "MANUAL"
            events.append((ea, "IN", t_in, method))
            events.append((ea, "OUT", t_out, "FACE"))
    day += timedelta(days=1)

events = [e for e in events if not (e[1] == "OUT" and (random.random() < 0.015 or (e[0] == ANOM_INC_EA and e[2].date() in ANOM_INC_DAYS)))]
ev_rows = []
# Face match scores for the demo (threshold calibration): a separate RNG so the rest of the seed is unchanged.
# Accepted check-ins score above the 0.42 threshold by definition.
score_rng = random.Random(2021)
for ea, typ, t, method in sorted(events, key=lambda e: (e[0], e[2])):
    school = next(a[2] for a in assignments if a[0] == ea)
    principal = school_users[school][0]
    manual = method == "MANUAL"
    score = None if manual else round(min(0.95, max(0.43, score_rng.gauss(0.63, 0.09))), 4)
    ev_rows.append((ea, typ, t.strftime("%Y-%m-%d %H:%M:%S") + "+03", method,
                    principal if manual else None, "تعذّر التعرف على الوجه" if manual else None, score))
insert("attendance_events", ["employee_assignment_id", "event_type", "event_time", "verification_method", "recorded_by", "manual_reason", "match_score"], ev_rows)

# Rejected kiosk attempts already reviewed by the principal (demo data for the Otsu calibration, school 1 and 2):
# confirmed = genuine scores BELOW the threshold (what accepted check-ins can never show), denied = impostors.
att_rows = []
for school in (1, 2):
    principal = school_users[school][0]
    staff = [a for a in assignments if a[2] == school]
    for k in range(40):
        ea_row = staff[score_rng.randrange(len(staff))]
        when = (datetime.combine(TODAY, time(7, 40)) - timedelta(days=score_rng.randrange(1, 40), minutes=score_rng.randrange(60))).strftime("%Y-%m-%d %H:%M:%S") + "+03"
        genuine = k < 22
        score = round(min(0.419, max(0.2, score_rng.gauss(0.36, 0.05))), 4) if genuine else round(min(0.41, max(0.0, score_rng.gauss(0.17, 0.08))), 4)
        att_rows.append((school, when, principal, "sface-2021dec", ea_row[1], ea_row[0], score,
                         "CONFIRMED" if genuine else "DENIED", principal, when, "بيانات تجريبية للعرض"))
insert("face_rejected_attempts", ["school_id", "created_at", "created_by", "model", "claimed_employee_id", "claimed_assignment_id",
                                  "score", "status", "reviewed_by", "reviewed_at", "review_note"], att_rows)

# ---------------- school requests ----------------
REQ_SAMPLES = [
    ("MAINTENANCE", "إصلاح سقف قاعة", "تسرّب مياه من سقف الصف الثامن أ"),
    ("TEACHERS", "نقص مدرّس رياضيات", "شاغر مدرّس رياضيات للصف التاسع"),
    ("TEXTBOOKS", "نقص كتب العلوم", "نقص 30 كتاب علوم للصف السابع"),
    ("FURNITURE", "مقاعد دراسية", "حاجة إلى 20 مقعداً"),
    ("COMPUTERS", "أجهزة مخبر المعلوماتية", "5 أجهزة معطّلة في المخبر"),
    ("OTHER", "تأمين مياه الشرب", "عطل في خزان المياه"),
]
FLOW = ["SUBMITTED", "UNDER_REVIEW", "APPROVED", "IN_PROGRESS", "COMPLETED", "CLOSED"]
FINALS = ["SUBMITTED", "UNDER_REVIEW", "UNDER_REVIEW", "APPROVED", "IN_PROGRESS", "COMPLETED", "CLOSED", "REJECTED", "RETURNED", "DRAFT"]
req_rows, hist_rows, comment_rows = [], [], []
# the director refers an accepted request to the department that handles that kind of request
DEPT_OF = {"MAINTENANCE": "BUILDINGS", "FURNITURE": "BUILDINGS", "TEACHERS": "ADMIN_AFFAIRS", "TEACHER_ACCOUNT": "ADMIN_AFFAIRS", "TEXTBOOKS": "PLANNING", "COMPUTERS": "PLANNING"}
for school_id, _, _, _ in SCHOOLS:
    p_user = school_users[school_id][0]
    for k in range(4):
        typ, title, desc = random.choice(REQ_SAMPLES)
        rid = nid("req")
        created = datetime(2026, 10, random.randint(5, 30), 9, random.randint(0, 59)) if k < 3 else datetime(2026, 11, random.randint(1, 11), 10, 0)
        final = random.choice(FINALS)
        severity, affected = random.randint(1, 5), random.choice([0, 15, 25, 50, 150])
        # grades touched by the problem (teacher / textbook needs name a grade); the certificate year (12) only exists in stage 3
        stage_grades = [g for g, _ in STAGE_GRADES[SCHOOL_STAGE[school_id]]]
        grades = [random.choice(stage_grades)] if typ in ("TEACHERS", "TEXTBOOKS") else []
        if SCHOOL_STAGE[school_id] == 3 and typ == "TEACHERS":
            grades = [12]
        req_rows.append((rid, f"REQ-{created:%Y%m%d}-{rid:06d}", school_id, p_user, typ, title, desc, final, severity, affected,
                         "{" + ",".join(map(str, grades)) + "}",
                         None if final == "DRAFT" else created.strftime("%Y-%m-%d %H:%M:%S") + "+03",
                         created.strftime("%Y-%m-%d %H:%M:%S") + "+03",
                         DEPT_OF.get(typ) if final in ("UNDER_REVIEW", "APPROVED", "IN_PROGRESS", "COMPLETED", "CLOSED") else None))
        hist_rows.append((rid, None, "DRAFT", p_user, None, created))
        if final == "DRAFT":
            continue
        if final == "REJECTED":
            path = ["SUBMITTED", "UNDER_REVIEW", "REJECTED"]
        elif final == "RETURNED":
            path = ["SUBMITTED", "UNDER_REVIEW", "RETURNED"]
        else:
            path = FLOW[:FLOW.index(final) + 1]
        prev, t = "DRAFT", created
        for st in path:
            t += timedelta(days=random.randint(1, 3))
            by = p_user if st in ("SUBMITTED", "CLOSED") else DIR_USER[SCHOOL_DIR[school_id]]
            note = {"REJECTED": "لا تتوفر ميزانية حالياً لهذا البند", "RETURNED": "يرجى إرفاق صورة توضّح حجم الضرر وعدد الصفوف المتأثرة",
                    "CLOSED": "تم استلام التنفيذ، شكراً"}.get(st)
            hist_rows.append((rid, prev, st, by, note, t))
            prev = st
        if final in ("UNDER_REVIEW", "IN_PROGRESS"):
            comment_rows.append((rid, DIR_USER[SCHOOL_DIR[school_id]], "تم التواصل مع قسم الأبنية المدرسية لتقدير الكلفة", t + timedelta(hours=2)))
            comment_rows.append((rid, p_user, "شكراً، الوضع يتفاقم مع بداية الشتاء", t + timedelta(hours=26)))
insert("school_requests", ["id", "request_number", "school_id", "created_by", "request_type", "title", "description", "status",
                           "severity", "affected_students", "affected_grades", "submitted_at", "created_at", "assigned_department"], req_rows)
insert("request_status_history", ["request_id", "old_status", "new_status", "changed_by", "notes", "changed_at"],
       [(r, o, n, b, note, t.strftime("%Y-%m-%d %H:%M:%S") + "+03") for r, o, n, b, note, t in hist_rows])
insert("request_comments", ["request_id", "author_id", "body", "created_at"],
       [(r, a, b, t.strftime("%Y-%m-%d %H:%M:%S") + "+03") for r, a, b, t in comment_rows])

insert("employee_leaves", ["employee_id", "leave_type", "start_date", "end_date", "notes", "created_by"], leave_rows)

# ---------------- lesson log (FR-SCH-08): one compensated lesson per school ----------------
lesson_exec_rows = []
for school_id, _, _, _ in SCHOOLS:
    sec_ids = {s[0] for s in sections if next(c for c in classes if c[0] == s[1])[1] == school_id}
    p = next(p for p in periods if p[3] in sec_ids)
    d = next(x for x in work_dates[3:] if (x.weekday() + 1) % 7 + 1 == p[4])
    lesson_exec_rows.append((p[0], d, "COMPENSATED", "عُوّضت بحصة إضافية يوم السبت", school_users[school_id][0]))
insert("lesson_executions", ["timetable_period_id", "lesson_date", "status", "notes", "recorded_by"], lesson_exec_rows)

# ---------------- outages (FR-ATT-18) and corrections (FR-ATT-12) ----------------
outage_rows, correction_rows = [], []
for school_id in (1, 3):
    d = work_dates[4 if school_id == 1 else 7]
    outage_rows.append((school_id, f"{d} 07:30:00+03", f"{d} 09:10:00+03", "POWER", "انقطاع كهرباء عام بالمنطقة",
                        school_users[school_id][0]))
for school_id, _, _, _ in SCHOOLS:
    principal, deputy = school_users[school_id]
    tchs = [a for a in assignments if a[2] == school_id and a[3] == "TEACHER"]
    a_pending, a_done = tchs[0], tchs[1]
    correction_rows.append((a_pending[0], str(work_dates[1]), "PRESENT", "كان المعلم بجولة صفية ونسي تسجيل الخروج",
                            deputy, "PENDING", None, None))
    correction_rows.append((a_done[0], str(work_dates[6]), "EXCUSED", "مراجعة طبية بموجب تقرير رسمي",
                            deputy, "APPROVED", principal, f"{work_dates[5]} 10:00:00+03"))
insert("power_outages", ["school_id", "starts_at", "ends_at", "outage_type", "notes", "recorded_by"], outage_rows)
insert("attendance_corrections", ["employee_assignment_id", "work_date", "corrected_status", "reason", "proposed_by",
                                  "status", "decided_by", "decided_at"], correction_rows)

# ---------------- term results / المحصّلات (FR-DATA-07, migration 010) ----------------
# Term 1: per school, Arabic + math of the first 2 sections. Math of section 1 gets one supervisor correction
# (+ personal notification to the teacher); Arabic of section 2 stays a teacher draft.
SUBJECT_NAME = {s: n for s, n, _ in SUBJECTS}
teacher_user_by_emp = {u[9]: u[0] for u in users if u[1] == 6}
sheet_rows, result_rows, corr_rows, grade_notif, submit_sql = [], [], [], [], []
result_id = 0
for school_id, _, _, _ in SCHOOLS:
    sup = supervisor_users[school_id]
    first_sections = sorted({ta[2] for ta in teaching if next(a[2] for a in assignments if a[0] == ta[1]) == school_id})[:2]
    for k, sec in enumerate(first_sections):
        for subj in (1, 2):
            ta = next(t for t in teaching if t[2] == sec and t[3] == subj)
            t_user = teacher_user_by_emp[ea_emp[ta[1]]]
            sheet_id = len(sheet_rows) + 1
            draft = (k == 1 and subj == 1)
            sheet_rows.append((sheet_id, ta[0], 1))
            enrs = section_enrollments[sec][: (15 if draft else None)]
            first_result = result_id + 1
            for enr in enrs:
                result_id += 1
                result_rows.append((result_id, sheet_id, enr, round(random.uniform(45, 98) * 2) / 2))
            if not draft:
                submit_sql.append(f"UPDATE result_sheets SET status='SUBMITTED', submitted_by={t_user}, "
                                  f"submitted_at='2026-11-05 11:00+03' WHERE id={sheet_id};")
            if k == 0 and subj == 2:
                old = result_rows[first_result - 1][3]
                new_score = min(100, old + 10)
                submit_sql.append("SET app.result_correction = 'on';")
                submit_sql.append(f"UPDATE term_results SET score={new_score} WHERE id={first_result};")
                submit_sql.append("RESET app.result_correction;")
                corr_rows.append((first_result, old, new_score, "خطأ في جمع علامة المذاكرة مع الشفهي", sup, "2026-11-07 09:30:00+03"))
                grade_notif.append((t_user, "تم تصحيح محصّلة من قبل الموجّه",
                                    f"{SUBJECT_NAME[subj]} — الفصل الأول: من {old} إلى {new_score}", "/grades", "2026-11-07 09:30:00+03"))
insert("result_sheets", ["id", "teaching_assignment_id", "term"], sheet_rows)
insert("term_results", ["id", "sheet_id", "enrollment_id", "score"], result_rows)
# submit first (corrections only apply to submitted sheets) — order: submit, then correction UPDATE
sql.extend([x for x in submit_sql if x.startswith("UPDATE result_sheets")])
sql.extend([x for x in submit_sql if not x.startswith("UPDATE result_sheets")])
insert("result_corrections", ["result_id", "old_score", "new_score", "reason", "corrected_by", "corrected_at"], corr_rows)
insert("notifications", ["user_id", "title", "body", "link", "created_at"], grade_notif)

# ---------------- end-of-year results for the promotion demo (migration 020) ----------------
# Schools 1 and 5 get the term results of BOTH terms for every subject (grade 12 excluded: it follows the baccalaureate),
# so the principal can show the year results, the submission to the directorate and the promotion. Existing sheets are kept
# (the Arabic draft of school 1 leaves some students "pending"). Separate RNG so the rest of the seed does not change.
PROMO_SCHOOLS = (1, 5)
prng = random.Random(2027)
cls_info = {c[0]: (c[1], c[4]) for c in classes}           # class id -> (school, grade)
sec_info = {sc[0]: cls_info[sc[1]] for sc in sections}     # section id -> (school, grade)
existing_sheets = {(sheet_rows[i][1], sheet_rows[i][2]) for i in range(len(sheet_rows))}
ability = {}
for sec, enrs in section_enrollments.items():
    if sec_info[sec][0] in PROMO_SCHOOLS:
        for enr in enrs:
            ability[enr] = prng.gauss(42, 6) if prng.random() < 0.09 else prng.gauss(71, 12)
promo_sheets, promo_results = [], []
first_promo_sheet = len(sheet_rows) + 1
for ta in teaching:
    school_id, grade = sec_info[ta[2]]
    if school_id not in PROMO_SCHOOLS or grade == 12:
        continue
    for term in (1, 2):
        if (ta[0], term) in existing_sheets:
            continue
        sheet_id = first_promo_sheet + len(promo_sheets)
        promo_sheets.append((sheet_id, ta[0], term))
        for enr in section_enrollments[ta[2]]:
            result_id += 1
            score = max(0, min(100, ability[enr] + prng.gauss(0, 9) + (2 if term == 2 else 0)))
            promo_results.append((result_id, sheet_id, enr, round(score * 2) / 2))
insert("result_sheets", ["id", "teaching_assignment_id", "term"], promo_sheets)
insert("term_results", ["id", "sheet_id", "enrollment_id", "score"], promo_results)
sql.append(f"""UPDATE result_sheets rs SET status = 'SUBMITTED', submitted_at = '{TODAY} 10:00+03',
  submitted_by = COALESCE((SELECT u.id FROM users u JOIN employee_assignments ea ON ea.employee_id = u.employee_id
                            JOIN teaching_assignments ta ON ta.employee_assignment_id = ea.id
                           WHERE ta.id = rs.teaching_assignment_id LIMIT 1), 1)
 WHERE rs.id BETWEEN {first_promo_sheet} AND {first_promo_sheet + len(promo_sheets) - 1};""")
# a few weak students already repeated a grade in this stage (they are transferred, not repeated again, if they fail)
weak = sorted((e for e, a in ability.items() if a < 50), key=lambda e: ability[e])[:5]
if weak:
    sql.append(f"UPDATE student_enrollments SET is_repeat = true WHERE id IN ({', '.join(map(str, weak))});")
# grade 12 of school 5: official baccalaureate outcome (a few left empty to enter during the demo)
bacc_rows = []
for sec, enrs in section_enrollments.items():
    if sec_info[sec] == (5, 12):
        for k, enr in enumerate(enrs):
            if k < 2:
                continue
            r = prng.random()
            if r < 0.72:
                bacc_rows.append((enr, "PASSED", None))
            elif r < 0.88:
                bacc_rows.append((enr, "SUPPLEMENTARY", "PASSED" if prng.random() < 0.5 else None))
            else:
                bacc_rows.append((enr, "FAILED", None))
insert("promotion_inputs", ["enrollment_id", "bacc_result", "supplementary_result"], bacc_rows)

# ---------------- messages & circulars (FR-MSG) ----------------
ministry_user = 1
msg_rows, rcpt_rows, msg_notif = [], [], []
def ts(d, h, m=0):
    return f"{d} {h:02d}:{m:02d}:00+03"
MSGS = [
    # (kind, sender_type, sender_ref, sender_user, subject, body, requires_ack, target_summary, sent day offset, recipients)
    ("CIRCULAR", "MINISTRY", 1, ministry_user, "تعميم بشأن مواعيد امتحانات الفصل الأول",
     "تُجرى امتحانات الفصل الأول اعتباراً من 2026-12-20 وفق البرنامج المرفق. يُرجى إبلاغ الكادر والطلاب وتأكيد الاستلام.",
     True, "كل المديريات", 9, [("DIRECTORATE", 1), ("DIRECTORATE", 2)]),
    ("CIRCULAR", "MINISTRY", 1, ministry_user, "تعميم بشأن تفعيل نظام الحضور بالتعرف على الوجه",
     "يُطلب من مدراء المدارس استكمال تسجيل وجوه الكادر التدريسي والإداري قبل نهاية الشهر الجاري.",
     False, "كل المديريات", 4, [("DIRECTORATE", 1), ("DIRECTORATE", 2)]),
    # each directorate forwards the ministry circular to its own schools
    ("NOTICE", "DIRECTORATE", 1, dir_user, "إحالة: تعميم بشأن مواعيد امتحانات الفصل الأول",
     "إحالة من تعميم وزارة التربية:\n\nتُجرى امتحانات الفصل الأول اعتباراً من 2026-12-20 وفق البرنامج المرفق. يُرجى إبلاغ الكادر والطلاب وتأكيد الاستلام.",
     True, "كل مدارس المديرية", 7, [("SCHOOL", s[0]) for s in SCHOOLS if SCHOOL_DIR[s[0]] == 1]),
    ("NOTICE", "DIRECTORATE", 2, dir2_user, "إحالة: تعميم بشأن مواعيد امتحانات الفصل الأول",
     "إحالة من تعميم وزارة التربية:\n\nتُجرى امتحانات الفصل الأول اعتباراً من 2026-12-20 وفق البرنامج المرفق. يُرجى إبلاغ الكادر والطلاب وتأكيد الاستلام.",
     True, "كل مدارس المديرية", 7, [("SCHOOL", s[0]) for s in SCHOOLS if SCHOOL_DIR[s[0]] == 2]),
    ("NOTICE", "DIRECTORATE", 1, dir_user, "اجتماع مدراء المدارس",
     "يُعقد اجتماع مدراء المدارس يوم الخميس القادم الساعة العاشرة صباحاً في مبنى المديرية.",
     True, "كل مدارس المديرية", 6, [("SCHOOL", s[0]) for s in SCHOOLS if SCHOOL_DIR[s[0]] == 1]),
    ("NOTICE", "DIRECTORATE", 2, dir2_user, "زيارة ميدانية لمدارس الريف",
     "ستقوم لجنة من المديرية بزيارة مدارس ريف دمشق الأسبوع القادم، يُرجى تجهيز سجلات الدوام.",
     True, "كل مدارس المديرية", 5, [("SCHOOL", s[0]) for s in SCHOOLS if SCHOOL_DIR[s[0]] == 2]),
    ("MESSAGE", "SCHOOL", 1, school_users[1][0], "طلب تزويد المدرسة بكتب إضافية",
     "نرجو تزويدنا بنسخ إضافية من كتاب العلوم للصف السابع بسبب زيادة عدد الطلاب.",
     False, "المديرية", 3, [("DIRECTORATE", 1)]),
]
for i, (kind, stype, sref, suser, subj, body, ack, summary, ago, rcpts) in enumerate(MSGS, start=1):
    sent_day = work_dates[min(ago, len(work_dates) - 1)]
    msg_rows.append((i, kind, stype, sref, suser, subj, body, ack, summary, "SENT", ts(sent_day, 9, 15), ts(sent_day, 9, 0)))
    for k, (rtype, rid) in enumerate(rcpts):
        opened = random.random() < 0.7
        acked = ack and opened and random.random() < 0.7
        opener = (school_users[rid][0] if rtype == "SCHOOL" else DIR_USER[rid]) if opened else None
        rcpt_rows.append((i, rtype, rid, ts(sent_day, 11, k) if opened else None, opener,
                          ts(sent_day, 12, k) if acked else None, opener if acked else None))
        msg_notif.append((rid if rtype == "SCHOOL" else None, rid if rtype == "DIRECTORATE" else None,
                          f"{'تعميم من الوزارة' if kind == 'CIRCULAR' else 'إشعار من المديرية' if kind == 'NOTICE' else 'رسالة من مدرسة'}: {subj}",
                          f"/messages?box=inbox&open={i}", i, ts(sent_day, 9, 15)))
# recipient rows must be inserted while the message is still DRAFT (FR-MSG-07 trigger), then the message is sent
insert("messages", ["id", "kind", "sender_type", "sender_ref_id", "sender_user_id", "subject", "body", "requires_ack", "target_summary",
                    "status", "sent_at", "created_at"],
       [r[:9] + ("DRAFT", None, r[11]) for r in msg_rows])
insert("message_recipients", ["message_id", "recipient_type", "recipient_ref_id", "opened_at", "opened_by", "acknowledged_at", "acknowledged_by"], rcpt_rows)
for r in msg_rows:
    sql.append(f"UPDATE messages SET status = 'SENT', sent_at = '{r[10]}' WHERE id = {r[0]};")
insert("notifications", ["school_id", "directorate_id", "title", "link", "message_id", "created_at"], msg_notif)

# ---------------- write ----------------
seq_fix = """
-- sync sequences with explicit ids
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT c.table_name, c.column_name, pg_get_serial_sequence(c.table_schema||'.'||c.table_name, c.column_name) AS seq
           FROM information_schema.columns c
           WHERE c.table_schema = 'public' AND pg_get_serial_sequence(c.table_schema||'.'||c.table_name, c.column_name) IS NOT NULL
  LOOP
    EXECUTE format('SELECT setval(%L, COALESCE((SELECT MAX(%I) FROM %I), 0) + 1, false)', r.seq, r.column_name, r.table_name);
  END LOOP;
END $$;
"""
# ---------------- baccalaureate: the first student of every school with a baccalaureate class (recorded by the directorate) ----------------
# Deterministic pseudo-random totals (out of 2400); only the top student of each school is stored.
sql.append(f"""INSERT INTO baccalaureate_results (student_id, exam_year, total_score, max_score, imported_by)
SELECT t.student_id, 2026, t.total, 2400, (SELECT u.id FROM users u WHERE u.directorate_id = t.directorate_id ORDER BY u.id LIMIT 1)
  FROM (SELECT DISTINCT ON (c.school_id) se.student_id, sch.directorate_id,
               round((1250 + (abs(hashtext(st.student_number)) % 1100))::numeric, 1) AS total
          FROM student_enrollments se
          JOIN sections sc ON sc.id = se.section_id
          JOIN classes c ON c.id = sc.class_id AND c.grade_level = 12
          JOIN schools sch ON sch.id = c.school_id
          JOIN students st ON st.id = se.student_id
         WHERE se.status = 'ACTIVE'
         ORDER BY c.school_id, round((1250 + (abs(hashtext(st.student_number)) % 1100))::numeric, 1) DESC) t;""")

# ---------------- requests from the directorates to the ministry ----------------
MIN_REQ = [  # (directorate id, type, title, description, severity, status)
    (1, "TEACHERS", "نقص معلمي رياضيات وفيزياء لمدارس دمشق", "تحتاج المديرية 6 معلمين (رياضيات وفيزياء) للصف الثاني عشر بسبب إحالات على التقاعد.", 5, "UNDER_REVIEW"),
    (1, "BUDGET", "اعتماد مالي لصيانة سقوف ثلاث مدارس", "تقدير كلفة الصيانة قبل بدء فصل الشتاء مرفوع مع الطلب.", 4, "APPROVED"),
    (1, "TEXTBOOKS", "تأمين كتب الصف السابع", "نقص بنسبة 15% بالكتب المدرسية لمدارس الحلقة الثانية.", 3, "DRAFT"),
    (2, "BUILDINGS", "ترميم مبنى مدرسة التل الثانوية", "تشققات بجدران الطابق الثاني تحتاج كشفاً هندسياً وترميماً.", 5, "SUBMITTED"),
    (2, "EQUIPMENT", "تجهيز مخابر الحلقة الثانية بريف دمشق", "أجهزة مخبر العلوم قديمة وغير صالحة لـ 3 مدارس.", 3, "RETURNED"),
]
mr_rows, mr_hist = [], []
for i, (dir_id, typ, title, desc, sev, status) in enumerate(MIN_REQ, start=1):
    created = datetime(2026, 11, 8 + i, 10, 0)
    mr_rows.append((i, f"MIN-{created:%Y%m%d}-{i:06d}", dir_id, DIR_USER[dir_id], typ, title, desc, sev, status,
                    None if status == "DRAFT" else created.strftime("%Y-%m-%d %H:%M:%S") + "+03", created.strftime("%Y-%m-%d %H:%M:%S") + "+03"))
    mr_hist.append((i, None, "DRAFT", DIR_USER[dir_id], None, created))
    path = {"DRAFT": [], "SUBMITTED": ["SUBMITTED"], "UNDER_REVIEW": ["SUBMITTED", "UNDER_REVIEW"], "APPROVED": ["SUBMITTED", "UNDER_REVIEW", "APPROVED"],
            "RETURNED": ["SUBMITTED", "UNDER_REVIEW", "RETURNED"]}[status]
    prev, t = "DRAFT", created
    for st_ in path:
        t += timedelta(days=1)
        mr_hist.append((i, prev, st_, DIR_USER[dir_id] if st_ == "SUBMITTED" else ministry_user,
                        "يرجى إرفاق الكشف الفني وتقدير الكلفة" if st_ == "RETURNED" else None, t))
        prev = st_
insert("ministry_requests", ["id", "request_number", "directorate_id", "created_by", "request_type", "title", "description", "severity", "status", "submitted_at", "created_at"], mr_rows)
insert("ministry_request_history", ["request_id", "old_status", "new_status", "changed_by", "notes", "changed_at"],
       [(r, o, n, b_, note, t_.strftime("%Y-%m-%d %H:%M:%S") + "+03") for r, o, n, b_, note, t_ in mr_hist])

header = f"""-- AUTO-GENERATED by database/generate_seed.py — do not edit by hand.
-- Pilot data: 1 ministry, 2 directorates, 8 schools, {len(employees)} employees, {len(students)} students,
-- {len(periods)} timetable periods, {len(ev_rows)} attendance events, {len(req_rows)} requests.
-- Load into an EMPTY database created from schema.sql (which already includes migrations). All test users: password Test@1234
BEGIN;
DELETE FROM roles;  -- migrations may have inserted roles; seed defines them with fixed ids
"""
OUT.write_text(header + "\n\n".join(sql) + "\n" + seq_fix + "COMMIT;\nANALYZE;  -- fresh statistics, otherwise the first report queries plan badly\n", encoding="utf-8")
print(header)
