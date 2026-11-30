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

// The outsider is an admin of team 2 only; make them a site admin.
const siteAdmin = outsider;
const makeSiteAdmin = () =>
  queryRows("UPDATE users SET is_site_admin = true WHERE id = $1", [siteAdmin]);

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
  assert.equal(users.find((u) => u.id === siteAdmin).is_site_admin, true);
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

test("the flag is not granted by being a team admin or settable through the API", async () => {
  await request("GET", "/api/site-admin/users", 403, { user: admin });
  await request("PATCH", "/api/users/me", 400, {
    user: member,
    body: { is_site_admin: true },
  });
  const [row] = await queryRows("SELECT is_site_admin FROM users WHERE id = $1", [member]);
  assert.equal(row.is_site_admin, false);
});
