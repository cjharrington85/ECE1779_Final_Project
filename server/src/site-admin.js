const bcrypt = require("bcrypt");
const { pool } = require("./db");

// Site admins are ordinary user accounts identified by email. Nothing is stored
// in the schema; the list comes from deployment config so no personal data is
// committed:
//   SITE_ADMIN_ACCOUNTS  entries separated by commas or newlines, each either
//                        "email" or "username:email"
//   SITE_ADMIN_EMAIL     a single extra admin email (kept for simple setups)
//   SITE_ADMIN_PASSWORD  initial password given to accounts that do not exist yet
//   SITE_ADMIN_RESET_PASSWORD=true  also reset EXISTING accounts to that password
// The env vars are read on each call so tests and deployments can change them.

const MIN_PASSWORD_LENGTH = 12;

function parseAccounts() {
  const accounts = new Map(); // email -> username
  const entries = [
    ...(process.env.SITE_ADMIN_ACCOUNTS ?? "").split(/[,\n]/),
    process.env.SITE_ADMIN_EMAIL ?? "",
  ];

  for (const raw of entries) {
    const entry = raw.trim();
    if (!entry) continue;
    const separator = entry.indexOf(":");
    const username = separator === -1 ? null : entry.slice(0, separator).trim();
    const email = (separator === -1 ? entry : entry.slice(separator + 1))
      .trim()
      .toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error(`Invalid site admin entry: "${entry}"`);
    }
    accounts.set(email, username || email.split("@")[0]);
  }
  return accounts;
}

function isSiteAdminEmail(email) {
  return parseAccounts().has(String(email).trim().toLowerCase());
}

// Creates any configured site admin accounts that are missing. Existing
// accounts keep their password, so admins who changed it are not locked out,
// unless SITE_ADMIN_RESET_PASSWORD=true. Because email is unique, nobody can
// register an admin address themselves once this has run.
async function ensureSiteAdminAccounts() {
  const accounts = parseAccounts();
  if (accounts.size === 0) return;

  const password = process.env.SITE_ADMIN_PASSWORD;
  if (!password) {
    console.warn(
      "Site admin emails are configured but SITE_ADMIN_PASSWORD is not set; " +
        "no accounts were created. Until they exist, anyone could register those addresses.",
    );
    return;
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(
      `SITE_ADMIN_PASSWORD must be at least ${MIN_PASSWORD_LENGTH} characters`,
    );
  }

  const reset = process.env.SITE_ADMIN_RESET_PASSWORD === "true";
  const hash = await bcrypt.hash(password, 12);
  const conflict = reset
    ? "ON CONFLICT (lower(email)) DO UPDATE SET password_hash = EXCLUDED.password_hash"
    : "ON CONFLICT DO NOTHING";

  for (const [email, username] of accounts) {
    try {
      await pool.query(
        `INSERT INTO users (email, username, password_hash)
         VALUES ($1, $2, $3) ${conflict}`,
        [email, username, hash],
      );
    } catch (error) {
      if (error.code !== "23505") throw error;
      throw new Error(
        `Could not create site admin ${email}: username "${username}" is taken`,
      );
    }

    // DO NOTHING also swallows a username clash with a different user.
    const exists = await pool.query(
      "SELECT 1 FROM users WHERE lower(email) = $1",
      [email],
    );
    if (exists.rows.length === 0) {
      throw new Error(
        `Could not create site admin ${email}: username "${username}" is taken`,
      );
    }
  }
  console.log(`Site admin accounts ready (${accounts.size})`);
}

module.exports = { isSiteAdminEmail, ensureSiteAdminAccounts };
