const express = require("express");
const { pool } = require("../db");
const { isValidId } = require("../utils/validation");

const router = express.Router();

const MAX_LIMIT = 200;
const DEFAULT_LIMIT = 50;

// Fixed queries per table. Table names never come from SQL string building,
// every query is scoped to one team, and password_hash is never selected.
const TABLES = {
  team_members: {
    columns: "SELECT user_id, role, joined_at FROM team_members",
    where: "team_id = $1",
    order: "joined_at, user_id",
  },
  users: {
    columns: `SELECT u.id, u.username, u.email, u.created_at
              FROM users u JOIN team_members tm ON tm.user_id = u.id`,
    where: "tm.team_id = $1",
    order: "u.id",
  },
  projects: {
    columns: "SELECT id, team_id, name, description, created_at FROM projects",
    where: "team_id = $1",
    order: "id",
  },
  tasks: {
    columns: `SELECT t.id, t.project_id, t.title, t.description, t.status,
                     t.priority, t.assignee_id, t.created_by, t.due_date,
                     t.created_at, t.updated_at
              FROM tasks t JOIN projects p ON p.id = t.project_id`,
    where: "p.team_id = $1",
    order: "t.id",
  },
};

function parseNonNegativeInt(value, fallback) {
  if (value === undefined) return fallback;
  if (typeof value !== "string" || !/^\d{1,9}$/.test(value)) return null;
  return Number(value);
}

// List the tables a team admin may view
router.get("/teams/:teamId/tables", async (req, res, next) => {
  try {
    if (!(await requireTeamAdmin(req, res))) return;
    return res.status(200).json({ tables: Object.keys(TABLES) });
  } catch (error) {
    next(error);
  }
});

// View one table, restricted to the admin's own team
router.get("/teams/:teamId/tables/:name", async (req, res, next) => {
  try {
    const table = Object.hasOwn(TABLES, req.params.name)
      ? TABLES[req.params.name]
      : null;

    const limit = parseNonNegativeInt(req.query.limit, DEFAULT_LIMIT);
    const offset = parseNonNegativeInt(req.query.offset, 0);
    if (limit === null || limit < 1 || offset === null) {
      return res.status(400).json({ error: "Invalid limit or offset" });
    }

    if (!(await requireTeamAdmin(req, res))) return;

    if (!table) {
      return res.status(404).json({ error: "Unknown table" });
    }

    const result = await pool.query(
      `${table.columns} WHERE ${table.where} ORDER BY ${table.order} LIMIT $2 OFFSET $3`,
      [req.params.teamId, Math.min(limit, MAX_LIMIT), offset],
    );

    return res.status(200).json({
      table: req.params.name,
      limit: Math.min(limit, MAX_LIMIT),
      offset,
      rows: result.rows,
    });
  } catch (error) {
    next(error);
  }
});

// Sends the error response itself and returns false unless the caller is an
// admin of the requested team.
async function requireTeamAdmin(req, res) {
  const { teamId } = req.params;
  if (!isValidId(teamId)) {
    res.status(400).json({ error: "Invalid team ID" });
    return false;
  }

  const result = await pool.query(
    "SELECT role FROM team_members WHERE team_id = $1 AND user_id = $2",
    [teamId, req.user.id],
  );

  if (result.rows[0]?.role !== "admin") {
    res.status(403).json({ error: "Admin permission required" });
    return false;
  }
  return true;
}

module.exports = router;
