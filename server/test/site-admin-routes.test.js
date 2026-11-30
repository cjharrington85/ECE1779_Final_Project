const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  admin,
  member,
  outsider,
  request,
  queryRows,
  testEndpointAuthentication,
} = require("./route-test-support");

// The site admin is whichever account matches SITE_ADMIN_EMAIL, compared
// case-insensitively and ignoring spaces. Use the outsider (admin of team 2 only).
process.env.SITE_ADMIN_EMAIL = "  Outsider@Example.test ";
const siteAdmin = outsider;
const makeSiteAdmin = async () => {};

testEndpointAuthentication("GET", "/api/site-admin/teams");
testEndpointAuthentication("GET", "/api/site-admin/users");

test("site-admin listings are denied to everyone else", async () => {
  for (const user of [admin, member]) {
    for (const url of ["/api/site-admin/teams", "/api/site-admin/users"]) {
      assert.deepEqual(await request("GET", url, 403, { user }), {
        error: "Site admin permission required",
      });
    }
  }
});

test("site admin lists every team with member counts", async () => {
  await makeSiteAdmin();
  const { teams } = await request("GET", "/api/site-admin/teams", 200, { user: siteAdmin });
  assert.deepEqual(
    teams.map((t) => [t.name, t.member_count]),
    [["Primary team", 2], ["Other team", 2]],
  );
});

test("site admin lists every user without password hashes", async () => {
  await makeSiteAdmin();
  const { users } = await request("GET", "/api/site-admin/users", 200, { user: siteAdmin });
  assert.equal(users.length, 3);
  for (const user of users) assert.equal("password_hash" in user, false);
});

test("site admin can view, add, promote and demote in a team they do not belong to", async () => {
  await makeSiteAdmin();
  const members = await request("GET", "/api/teams/1/members", 200, { user: siteAdmin });
  assert.equal(members.members.length, 2);

  await request("POST", "/api/teams/1/members", 201, {
    user: siteAdmin,
    body: { userId: siteAdmin },
  });

  const promoted = await request("PATCH", `/api/teams/1/members/${member}`, 200, {
    user: siteAdmin,
    body: { role: "admin" },
  });
  assert.equal(promoted.member.role, "admin");

  const demoted = await request("PATCH", `/api/teams/1/members/${member}`, 200, {
    user: siteAdmin,
    body: { role: "member" },
  });
  assert.equal(demoted.member.role, "member");
});

test("site admin still cannot demote the last team admin", async () => {
  await makeSiteAdmin();
  await request("PATCH", `/api/teams/1/members/${admin}`, 409, {
    user: siteAdmin,
    body: { role: "member" },
  });
});

test("the role comes from configuration, not from the database or the request", async () => {
  await request("GET", "/api/site-admin/users", 403, { user: admin });
  await request("PATCH", "/api/users/me", 400, {
    user: member,
    body: { is_site_admin: true },
  });
});

test("with no SITE_ADMIN_EMAIL configured nobody is a site admin", async () => {
  const saved = process.env.SITE_ADMIN_EMAIL;
  delete process.env.SITE_ADMIN_EMAIL;
  try {
    await request("GET", "/api/site-admin/users", 403, { user: siteAdmin });
  } finally {
    process.env.SITE_ADMIN_EMAIL = saved;
  }
});

test("login reports the site admin flag only for the configured account", async () => {
  const bcrypt = require("bcrypt");
  const hash = await bcrypt.hash("password-123", 4);
  await queryRows("UPDATE users SET password_hash = $1", [hash]);
  for (const [email, expected] of [
    ["outsider@example.test", true],
    ["admin@example.test", false],
  ]) {
    const body = await request("POST", "/api/auth/login", 200, {
      user: null,
      body: { email, password: "password-123" },
    });
    assert.equal(body.user.is_site_admin, expected);
  }
});

test("SITE_ADMIN_ACCOUNTS supports several admins, usernames, and bad entries", async () => {
  const { isSiteAdminEmail } = require("../src/site-admin");
  const saved = { ...process.env };
  try {
    process.env.SITE_ADMIN_ACCOUNTS = "alice:Alice@Example.test,\n bob@example.test\n";
    assert.equal(isSiteAdminEmail("alice@example.test"), true);
    assert.equal(isSiteAdminEmail(" BOB@example.test "), true);
    assert.equal(isSiteAdminEmail("outsider@example.test"), true); // SITE_ADMIN_EMAIL still counts
    assert.equal(isSiteAdminEmail("carol@example.test"), false);
    process.env.SITE_ADMIN_ACCOUNTS = "not-an-email";
    assert.throws(() => isSiteAdminEmail("x@example.test"), /Invalid site admin entry/);
  } finally {
    process.env.SITE_ADMIN_ACCOUNTS = saved.SITE_ADMIN_ACCOUNTS ?? "";
    if (saved.SITE_ADMIN_ACCOUNTS === undefined) delete process.env.SITE_ADMIN_ACCOUNTS;
  }
});

test("ensureSiteAdminAccounts creates missing accounts and keeps changed passwords", async () => {
  const bcrypt = require("bcrypt");
  const { ensureSiteAdminAccounts } = require("../src/site-admin");
  const saved = { ...process.env };
  const hashOf = async (email) =>
    (await queryRows("SELECT password_hash FROM users WHERE email = $1", [email]))[0]?.password_hash;
  try {
    process.env.SITE_ADMIN_ACCOUNTS = "alice:alice@example.test,bob@example.test";
    process.env.SITE_ADMIN_PASSWORD = "initial-password-1";
    delete process.env.SITE_ADMIN_RESET_PASSWORD;

    await ensureSiteAdminAccounts();
    const rows = await queryRows("SELECT username, email FROM users WHERE email IN ('alice@example.test','bob@example.test') ORDER BY email");
    assert.deepEqual(rows.map((r) => r.username), ["alice", "bob"]);
    assert.equal(await bcrypt.compare("initial-password-1", await hashOf("alice@example.test")), true);

    // Alice changes her password; a restart must not undo it.
    const changed = await bcrypt.hash("alice-own-password", 4);
    await queryRows("UPDATE users SET password_hash = $1 WHERE email = 'alice@example.test'", [changed]);
    await ensureSiteAdminAccounts();
    assert.equal(await hashOf("alice@example.test"), changed);

    // Explicit reset puts the initial password back.
    process.env.SITE_ADMIN_RESET_PASSWORD = "true";
    await ensureSiteAdminAccounts();
    assert.equal(await bcrypt.compare("initial-password-1", await hashOf("alice@example.test")), true);

    // A username that belongs to someone else is reported, not silently skipped.
    process.env.SITE_ADMIN_ACCOUNTS = "member:carol@example.test";
    await assert.rejects(ensureSiteAdminAccounts(), /username "member" is taken/);

    // Too-short and missing passwords.
    process.env.SITE_ADMIN_PASSWORD = "short";
    await assert.rejects(ensureSiteAdminAccounts(), /at least 12/);
  } finally {
    for (const key of ["SITE_ADMIN_ACCOUNTS", "SITE_ADMIN_PASSWORD", "SITE_ADMIN_RESET_PASSWORD"]) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
});

test("a site admin cannot delete their own account", async () => {
  await request("DELETE", "/api/users/me", 403, { user: siteAdmin });
  const rows = await queryRows("SELECT 1 FROM users WHERE id = $1", [siteAdmin]);
  assert.equal(rows.length, 1);
});

test("a team admin can add a member by email (case-insensitive)", async () => {
  const added = await request("POST", "/api/teams/1/members", 201, {
    user: admin,
    body: { email: " OUTSIDER@example.test " },
  });
  assert.equal(added.member.user_id, siteAdmin);
  assert.equal(added.member.role, "member");
  await request("POST", "/api/teams/1/members", 409, {
    user: admin,
    body: { email: "outsider@example.test" },
  });
});

test("adding by email rejects unknown, invalid, and unauthorized requests", async () => {
  await request("POST", "/api/teams/1/members", 404, {
    user: admin,
    body: { email: "nobody@example.test" },
  });
  await request("POST", "/api/teams/1/members", 400, {
    user: admin,
    body: { email: "not-an-email" },
  });
  await request("POST", "/api/teams/1/members", 400, { user: admin, body: {} });
  await request("POST", "/api/teams/1/members", 403, {
    user: member,
    body: { email: "outsider@example.test" },
  });
});
