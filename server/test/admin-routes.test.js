const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  admin,
  member,
  outsider,
  request,
  testEndpointAuthentication,
} = require("./route-test-support");

const tablesUrl = "/api/admin/teams/1/tables";

testEndpointAuthentication("GET", tablesUrl);
testEndpointAuthentication("GET", `${tablesUrl}/tasks`);

test("admin lists the viewable tables", async () => {
  const body = await request("GET", tablesUrl, 200);
  assert.deepEqual(body.tables, ["team_members", "users", "projects", "tasks"]);
});

test("admin views only rows from their own team", async () => {
  const tasks = await request("GET", `${tablesUrl}/tasks`, 200);
  assert.deepEqual(
    tasks.rows.map((row) => row.title),
    ["Primary task"],
  );

  const projects = await request("GET", `${tablesUrl}/projects`, 200);
  assert.deepEqual(
    projects.rows.map((row) => row.name),
    ["Primary project", "Empty project"],
  );

  const members = await request("GET", `${tablesUrl}/team_members`, 200);
  assert.deepEqual(
    members.rows.map((row) => row.user_id),
    ["1", "2"],
  );
});

test("users table is limited to team members and never exposes password_hash", async () => {
  const users = await request("GET", `${tablesUrl}/users`, 200);
  assert.deepEqual(
    users.rows.map((row) => row.username),
    ["admin", "member"],
  );
  for (const row of users.rows) {
    assert.equal("password_hash" in row, false);
  }
});

test("pagination applies limit and offset", async () => {
  const page = await request("GET", `${tablesUrl}/projects?limit=1&offset=1`, 200);
  assert.equal(page.rows.length, 1);
  assert.equal(page.rows[0].name, "Empty project");
  assert.equal(page.limit, 1);
  assert.equal(page.offset, 1);
});

test("invalid pagination is rejected", async () => {
  for (const query of ["limit=0", "limit=abc", "offset=-1", "limit=1e3"]) {
    await request("GET", `${tablesUrl}/tasks?${query}`, 400);
  }
});

test("non-admin team members are denied", async () => {
  await request("GET", tablesUrl, 403, { user: member });
  await request("GET", `${tablesUrl}/tasks`, 403, { user: member });
});

test("admins of other teams are denied", async () => {
  await request("GET", tablesUrl, 403, { user: outsider });
  await request("GET", `${tablesUrl}/tasks`, 403, { user: outsider });
});

test("unknown tables and invalid team IDs are rejected", async () => {
  await request("GET", `${tablesUrl}/pg_user`, 404);
  await request("GET", `${tablesUrl}/constructor`, 404);
  await request("GET", "/api/admin/teams/abc/tables/tasks", 400);
});
