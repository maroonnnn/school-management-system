import { Router } from "express";
import pool from "../config/database.js";
import { AuthRequest, authenticateToken, requireRole } from "../middleware/auth.middleware.js";
import { audit } from "../services/audit.service.js";
import { handle } from "../utils/http.js";

// The principal authorises the deputy(ies) of the school to act in his place: manual attendance and power outages,
// school requests and messages to the directorate. Reading the state is open to the principal and the deputy.
const router = Router();
router.use(authenticateToken, requireRole("SCHOOL_PRINCIPAL", "SCHOOL_DEPUTY"));

router.get(
  "/",
  handle<AuthRequest>(async (req, res) => {
    const u = req.user!;
    const r = await pool.query(
      `SELECT u.id, u.full_name,
              EXISTS (SELECT 1 FROM school_deputy_authorizations a WHERE a.school_id = u.school_id AND a.deputy_user_id = u.id AND a.is_active) AS authorized
         FROM users u JOIN roles ro ON ro.id = u.role_id AND ro.name = 'SCHOOL_DEPUTY'
        WHERE u.school_id = $1 AND u.is_active ORDER BY u.full_name`,
      [u.schoolId]
    );
    res.json({ success: true, data: { deputies: r.rows, authorized: u.role === "SCHOOL_DEPUTY" ? r.rows.find((d) => Number(d.id) === u.id)?.authorized ?? false : null } });
  })
);

router.put(
  "/",
  requireRole("SCHOOL_PRINCIPAL"),
  handle<AuthRequest>(async (req, res) => {
    const u = req.user!;
    const on = req.body?.authorized === true;
    const deputies = await pool.query(
      `SELECT u.id FROM users u JOIN roles ro ON ro.id = u.role_id AND ro.name = 'SCHOOL_DEPUTY' WHERE u.school_id = $1 AND u.is_active`, [u.schoolId]);
    for (const d of deputies.rows) {
      if (on) {
        await pool.query(
          `INSERT INTO school_deputy_authorizations (school_id, deputy_user_id, authorized_by)
           SELECT $1, $2, $3 WHERE NOT EXISTS (SELECT 1 FROM school_deputy_authorizations WHERE school_id = $1 AND deputy_user_id = $2 AND is_active)`,
          [u.schoolId, d.id, u.id]);
      } else {
        await pool.query(
          `UPDATE school_deputy_authorizations SET is_active = false, revoked_at = now() WHERE school_id = $1 AND deputy_user_id = $2 AND is_active`,
          [u.schoolId, d.id]);
      }
    }
    void audit({ userId: u.id, action: "DATA_UPDATE", entityType: "deputy_delegation", details: { authorized: on, deputies: deputies.rowCount }, req });
    res.json({ success: true, message: on ? "تم تفويض النائب" : "تم إلغاء التفويض" });
  })
);

export default router;
