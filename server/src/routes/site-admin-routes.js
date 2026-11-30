const express = require("express");
const { pool } = require("../db");

const router = express.Router();

// Everything under /api/site-admin requires the site-admin flag.
router.use((req, res, next) => {
  if (!req.user.isSiteAdmin) {
    return res.status(403).json({ error: "Site admin permission required" });
  }
  next();
});

// All teams, with member counts
router.get("/teams", async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT t.id, t.name, t.created_at,
              COUNT(tm.user_id)::int AS member_count
       FROM teams t
       LEFT JOIN team_members tm ON tm.team_id = t.id
       GROUP BY t.id
       ORDER BY t.id`,
    );
    return res.status(200).json({ teams: result.rows });
  } catch (error) {
    next(error);
  }
});

// All users (never includes password hashes), so members can be added by name
router.get("/users", async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT id, username, email, is_site_admin, created_at
       FROM users
       ORDER BY username`,
    );
    return res.status(200).json({ users: result.rows });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
