const assert = require("node:assert/strict");
const { test } = require("node:test");
const bcrypt = require("bcrypt");
const {
  admin,
  member,
  request,
  queryRows,
  testEndpointAuthentication,
} = require("./route-test-support");

// The outsider is configured as a site admin (12+ character passwords).
process.env.SITE_ADMIN_EMAIL = "outsider@example.test";
const url = "/api/users/me/password";
const body = { currentPassword: "old-password", newPassword: "new-password-1" };

testEndpointAuthentication("PATCH", url, body);

async function setPasswords(password) {
  const hash = await bcrypt.hash(password, 4);
  await queryRows("UPDATE users SET password_hash = $1", [hash]);
}

const storedHash = async (id) =>
  (await queryRows("SELECT password_hash FROM users WHERE id = $1", [id]))[0].password_hash;

test("PATCH password changes the hash and the new password works for login", async () => {
  await setPasswords("old-password");
  await request("PATCH", url, 200, { user: member, body });
  assert.equal(await bcrypt.compare("new-password-1", await storedHash(member)), true);
  assert.equal(await bcrypt.compare("old-password", await storedHash(member)), false);
  // other accounts are untouched
  assert.equal(await bcrypt.compare("old-password", await storedHash(admin)), true);
  await request("POST", "/api/auth/login", 200, {
    user: null,
    body: { email: "member@example.test", password: "new-password-1" },
  });
});

test("PATCH password rejects a wrong current password without changing anything", async () => {
  await setPasswords("old-password");
  const before = await storedHash(member);
  assert.deepEqual(
    await request("PATCH", url, 403, {
      user: member,
      body: { ...body, currentPassword: "wrong" },
    }),
    { error: "Current password is incorrect" },
  );
  assert.equal(await storedHash(member), before);
});

test("PATCH password validates the new password", async () => {
  await setPasswords("old-password");
  for (const newPassword of ["short", "x".repeat(73), 12345678, undefined]) {
    await request("PATCH", url, 400, {
      user: member,
      body: { currentPassword: "old-password", newPassword },
    });
  }
  await request("PATCH", url, 400, { user: member, body: {} });
});

test("site admins need at least 12 characters", async () => {
  await setPasswords("old-password");
  const siteAdmin = "3";
  await request("PATCH", url, 400, {
    user: siteAdmin,
    body: { currentPassword: "old-password", newPassword: "only-11-chr" },
  });
  await request("PATCH", url, 200, {
    user: siteAdmin,
    body: { currentPassword: "old-password", newPassword: "twelve-chars" },
  });
});
