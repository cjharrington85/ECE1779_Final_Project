const express = require("express");
const bcrypt = require("bcrypt");
const { pool } = require("../db");

const router = express.Router();

// Get logged-in user's profile
router.get("/me", async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT id, username, email, created_at
       FROM users
       WHERE id = $1`,
      [req.user.id],
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        error: "User not found",
      });
    }

    return res.status(200).json({
      user: result.rows[0],
    });
  } catch (error) {
    next(error);
  }
});

// Update logged-in user's profile
router.patch("/me", async (req, res, next) => {
  try {
    const { username, email } = req.body || {};

    if (username === undefined && email === undefined) {
      return res.status(400).json({
        error: "Provide a username or email to update",
      });
    }

    if (
      (username !== undefined &&
        (typeof username !== "string" ||
          !username.trim() ||
          username.trim().length > 100)) ||
      (email !== undefined &&
        (typeof email !== "string" ||
          email.trim().length > 254 ||
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())))
    ) {
      return res.status(400).json({
        error: "Invalid username or email",
      });
    }

    const result = await pool.query(
      `UPDATE users
       SET username = COALESCE($1, username),
           email = COALESCE($2, email)
       WHERE id = $3
       RETURNING id, username, email, created_at`,
      [
        username === undefined ? null : username.trim(),
        email === undefined ? null : email.trim().toLowerCase(),
        req.user.id,
      ],
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        error: "User not found",
      });
    }

    return res.status(200).json({
      user: result.rows[0],
    });
  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({
        error: "Username or email already exists",
      });
    }

    next(error);
  }
});

// Change the logged-in user's password (requires the current password)
router.patch("/me/password", async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body || {};

    if (typeof currentPassword !== "string" || typeof newPassword !== "string") {
      return res.status(400).json({
        error: "Current and new password are required",
      });
    }

    // Site admins have broader powers, so they need a longer password.
    const minLength = req.user.isSiteAdmin ? 12 : 8;
    // bcrypt only uses the first 72 bytes, so reject anything longer.
    if (newPassword.length < minLength || Buffer.byteLength(newPassword) > 72) {
      return res.status(400).json({
        error: `New password must be ${minLength} to 72 bytes long`,
      });
    }

    const result = await pool.query(
      "SELECT password_hash FROM users WHERE id = $1",
      [req.user.id],
    );
    const user = result.rows[0];

    if (!user || !(await bcrypt.compare(currentPassword, user.password_hash))) {
      return res.status(403).json({
        error: "Current password is incorrect",
      });
    }

    await pool.query("UPDATE users SET password_hash = $1 WHERE id = $2", [
      await bcrypt.hash(newPassword, 12),
      req.user.id,
    ]);

    return res.status(200).json({ message: "Password updated" });
  } catch (error) {
    next(error);
  }
});

// Delete logged-in user's account
router.delete("/me", async (req, res, next) => {
  try {
    // Site admin accounts are managed by the deployment (and recreated at startup)
    if (req.user.isSiteAdmin) {
      return res.status(403).json({
        error: "Site admin accounts cannot be deleted here",
      });
    }

    // Prevent admins from deleting accounts while managing teams
    const result = await pool.query(
      `DELETE FROM users
       WHERE id = $1
         AND NOT EXISTS (
           SELECT 1
           FROM team_members
           WHERE user_id = $1
             AND role = 'admin'
         )
       RETURNING id, username, email`,
      [req.user.id],
    );

    if (result.rows.length === 0) {
      const adminCheck = await pool.query(
        `SELECT 1
         FROM team_members
         WHERE user_id = $1
           AND role = 'admin'
         LIMIT 1`,
        [req.user.id],
      );

      if (adminCheck.rows.length > 0) {
        return res.status(409).json({
          error: "Delete your teams before deleting your account",
        });
      }

      return res.status(404).json({
        error: "User not found",
      });
    }

    return res.status(200).json({
      message: "User account deleted successfully",
      user: result.rows[0],
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
