const bcrypt = require("bcrypt");
const { pool } = require("./db");

// The site admin is an ordinary user account identified by the configured
// SITE_ADMIN_EMAIL. Nothing is stored in the schema. The email is read on each
// call so it can be configured by the deployment (env var / Docker secret).
function isSiteAdminEmail(email) {
  const configured = process.env.SITE_ADMIN_EMAIL?.trim().toLowerCase();
  return Boolean(configured) && String(email).trim().toLowerCase() === configured;
}

// Creates the account (or resets its password to the configured secret) at
// startup. Because email is unique, nobody can register the admin address
// themselves once this has run.
async function ensureSiteAdminAccount() {
  const email = process.env.SITE_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SITE_ADMIN_PASSWORD;

  if (!email) return;
  if (!password) {
    console.warn(
      "SITE_ADMIN_EMAIL is set but SITE_ADMIN_PASSWORD is not; the admin account was not created. " +
        "Until it exists, anyone could register that address.",
    );
    return;
  }
  if (password.length < 12) {
    throw new Error("SITE_ADMIN_PASSWORD must be at least 12 characters");
  }

  const hash = await bcrypt.hash(password, 12);
  await pool.query(
    `INSERT INTO users (email, username, password_hash)
     VALUES ($1, $2, $3)
     ON CONFLICT (lower(email)) DO UPDATE SET password_hash = EXCLUDED.password_hash`,
    [email, process.env.SITE_ADMIN_USERNAME || "siteadmin", hash],
  );
  console.log("Site admin account is ready");
}

module.exports = { isSiteAdminEmail, ensureSiteAdminAccount };
