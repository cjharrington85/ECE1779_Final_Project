"use strict";

// ---- state -----------------------------------------------------------------
// The JWT lives in sessionStorage so a page refresh keeps you logged in but
// closing the tab does not. All user-supplied text is rendered with
// textContent, never innerHTML.
const state = {
  token: sessionStorage.getItem("token"),
  user: JSON.parse(sessionStorage.getItem("user") || "null"),
  teams: [],
  members: [],
  teamId: null,
  projectId: null,
  tab: "tasks",
  page: { offset: 0, limit: 25, count: 0 },
};

const $ = (id) => document.getElementById(id);

// ---- helpers ---------------------------------------------------------------
async function api(method, url, body) {
  const response = await fetch(url, {
    method,
    headers: {
      ...(state.token ? { Authorization: `Bearer ${state.token}` } : {}),
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 && state.token) {
    logout("Session expired, please log in again.");
    throw new Error("Session expired");
  }
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
}

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  Object.assign(node, props);
  node.append(...children);
  return node;
}

function toast(message) {
  const node = el("div", { className: "toast", textContent: message });
  $("toasts").append(node);
  setTimeout(() => node.remove(), 4000);
}

function report(error) {
  toast(error.message);
}

const currentTeam = () => state.teams.find((t) => t.id === state.teamId);
const isSiteAdmin = () => Boolean(state.user?.is_site_admin);
// Real team admin: may create projects and use the data viewer.
const isAdmin = () => currentTeam()?.role === "admin";
// Team admins and site admins may change roles.
const canManageMembers = () => isAdmin() || isSiteAdmin();
// Every team member may view the member list; site admins may view any team.
const canViewMembers = () => isMember() || isSiteAdmin();
// Site admins can open teams they do not belong to; those have no role.
const isMember = () => Boolean(currentTeam()?.role);

// ---- auth ------------------------------------------------------------------
function showAuthForm(register = false) {
  $("login-form").hidden = register;
  $("register-form").hidden = !register;
  $("auth-error").textContent = "";
  $("auth-success").textContent = "";
}

$("show-register").addEventListener("click", (event) => {
  event.preventDefault();
  showAuthForm(true);
});

$("show-login").addEventListener("click", (event) => {
  event.preventDefault();
  showAuthForm();
});

function showView() {
  const loggedIn = Boolean(state.token);
  $("auth-view").hidden = loggedIn;
  $("app-view").hidden = !loggedIn;
}

function logout(message = "") {
  state.token = null;
  state.user = null;
  sessionStorage.clear();
  live.close();
  showAuthForm();
  $("auth-error").textContent = message;
  showView();
}

$("login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  try {
    const data = await api("POST", "/api/auth/login", {
      email: form.get("email"),
      password: form.get("password"),
    });
    state.token = data.token;
    state.user = data.user;
    sessionStorage.setItem("token", data.token);
    sessionStorage.setItem("user", JSON.stringify(data.user));
    event.target.reset();
    $("auth-error").textContent = "";
    await start();
  } catch (error) {
    $("auth-error").textContent = error.message;
  }
});

$("register-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  try {
    await api("POST", "/api/auth/register", {
      username: form.get("username"),
      email: form.get("email"),
      password: form.get("password"),
    });
    event.target.reset();
    showAuthForm();
    $("auth-success").textContent = "Account created. You can log in now.";
  } catch (error) {
    $("auth-error").textContent = error.message;
  }
});

$("logout").addEventListener("click", () => logout());

$("password-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  try {
    await api("PATCH", "/api/users/me/password", {
      currentPassword: form.get("currentPassword"),
      newPassword: form.get("newPassword"),
    });
    event.target.reset();
    event.target.hidden = true;
    toast("Password updated");
  } catch (error) {
    report(error);
  }
});

// Deleting the account needs the password again: it is verified through the
// login endpoint with plain fetch (api() would treat a 401 as an expired session).
$("delete-account").addEventListener("click", () => {
  $("delete-error").textContent = "";
  $("delete-form").reset();
  $("delete-dialog").showModal();
});

$("delete-cancel").addEventListener("click", () => $("delete-dialog").close());

$("delete-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = $("delete-confirm");
  button.disabled = true;
  try {
    const check = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: state.user.email,
        password: new FormData(event.target).get("password"),
      }),
    });
    if (!check.ok) throw new Error("Password is incorrect");

    await api("DELETE", "/api/users/me");
    $("delete-dialog").close();
    logout("Your account was deleted.");
  } catch (error) {
    $("delete-error").textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

$("change-password").addEventListener("click", () => {
  const form = $("password-form");
  form.hidden = !form.hidden;
  if (!form.hidden) form.elements.currentPassword.focus();
});

$("password-cancel").addEventListener("click", () => {
  $("password-form").reset();
  $("password-form").hidden = true;
});

// ---- teams -----------------------------------------------------------------
async function loadTeams() {
  const data = await api("GET", "/api/teams");
  state.teams = data.teams;
  if (isSiteAdmin()) {
    // Site admins see every team; teams they are not in have no role.
    const all = await api("GET", "/api/site-admin/teams");
    const own = new Map(state.teams.map((t) => [t.id, t]));
    state.teams = all.teams.map((t) => own.get(t.id) ?? { ...t, role: null });
  }
  const select = $("team-select");
  select.replaceChildren(
    ...state.teams.map((t) =>
      el("option", { value: t.id, textContent: `${t.name} (${t.role ?? "site admin"})` }),
    ),
  );
  if (!state.teams.some((t) => t.id === state.teamId)) {
    state.teamId = state.teams[0]?.id ?? null;
  }
  select.value = state.teamId ?? "";
  await onTeamChanged();
}

async function onTeamChanged() {
  state.projectId = null;
  live.unsubscribe();
  $("tab-data").hidden = !isAdmin();
  $("tab-members").hidden = !canViewMembers();
  $("new-project-form").hidden = !isAdmin();
  if (state.tab === "data" && !isAdmin()) setTab("tasks");
  if (state.tab === "members" && !canViewMembers()) setTab("tasks");
  // A site admin outside the team cannot see its projects, only its members.
  if (!isMember() && state.tab === "tasks") setTab("members");
  renderProject();
  await Promise.all([loadProjects(), loadMembers()]);
  if (state.tab === "data") await loadTableList();
  if (state.tab === "members") await renderMembers();
}

$("team-select").addEventListener("change", async (event) => {
  state.teamId = event.target.value;
  await onTeamChanged().catch(report);
});

$("new-team-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const { team } = await api("POST", "/api/teams", {
      name: new FormData(event.target).get("name"),
    });
    event.target.reset();
    state.teamId = team.id;
    await loadTeams();
  } catch (error) {
    report(error);
  }
});

// ---- members and assignment -------------------------------------------------
async function loadMembers() {
  state.members = [];
  if (!state.teamId) return;
  const data = await api("GET", `/api/teams/${state.teamId}/members`);
  state.members = data.members;
  fillAssigneeSelect($("new-task-assignee"), null);
}

// Options: Unassigned plus every team member. Values are user IDs or "".
function fillAssigneeSelect(select, selectedId) {
  select.replaceChildren(
    el("option", { value: "", textContent: "Unassigned" }),
    ...state.members.map((m) => el("option", { value: m.id, textContent: m.username })),
  );
  select.value = selectedId == null ? "" : String(selectedId);
}

// ---- projects --------------------------------------------------------------
async function loadProjects() {
  const list = $("project-list");
  list.replaceChildren();
  if (!state.teamId) return;
  if (!isMember()) {
    list.append(el("li", { textContent: "You are not a member of this team." }));
    return;
  }
  const projects = await api("GET", `/api/projects?team_id=${state.teamId}`);
  for (const project of projects) {
    const button = el("button", {
      className: project.id === state.projectId ? "" : "outline",
      textContent: project.name,
      onclick: () => selectProject(project),
    });
    list.append(el("li", {}, button));
  }
  if (projects.length === 0) list.append(el("li", { textContent: "No projects yet." }));
}

async function selectProject(project) {
  state.projectId = project.id;
  state.projectName = project.name;
  state.projectDescription = project.description;
  state.keyword = "";
  $("task-search").value = "";
  await loadProjects();
  renderProject();
  await loadTasks();
  live.subscribe(project.id);
}

function renderProject() {
  $("project-title").textContent = state.projectId ? state.projectName : "Select a project";
  $("project-description").textContent = state.projectId ? state.projectDescription || "" : "";
  $("project-description").hidden = !state.projectDescription || !state.projectId;
  $("task-search").hidden = !state.projectId;
  $("new-task-form").hidden = !state.projectId;
  $("task-table").hidden = true;
  $("task-empty").hidden = true;
  $("task-table").tBodies[0].replaceChildren();
}

$("new-project-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const form = new FormData(event.target);
    await api("POST", "/api/projects", {
      team_id: state.teamId,
      name: form.get("name"),
      description: form.get("description") || "",
    });
    event.target.reset();
    await loadProjects();
  } catch (error) {
    report(error);
  }
});

// ---- tasks -----------------------------------------------------------------
const STATUSES = ["todo", "in_progress", "done"];

async function loadTasks(highlightId) {
  if (!state.projectId) return;
  const keyword = state.keyword?.trim();
  const query = keyword ? `?keyword=${encodeURIComponent(keyword)}` : "";
  const tasks = await api("GET", `/api/projects/${state.projectId}/tasks${query}`);
  const body = $("task-table").tBodies[0];
  body.replaceChildren(
    ...tasks.map((task) => {
      const status = el("select", {}, ...STATUSES.map((s) => el("option", { value: s, textContent: s })));
      status.value = task.status;
      status.addEventListener("change", () =>
        api("PATCH", `/api/tasks/${task.id}`, { status: status.value }).catch((e) => {
          report(e);
          status.value = task.status;
        }),
      );
      const assignee = el("select", { title: "Assignee" });
      fillAssigneeSelect(assignee, task.assignee_id);
      assignee.addEventListener("change", () =>
        api("PATCH", `/api/tasks/${task.id}`, { assignee_id: assignee.value || null }).catch((e) => {
          report(e);
          assignee.value = task.assignee_id == null ? "" : String(task.assignee_id);
        }),
      );
      const row = el(
        "tr",
        {},
        el("td", { textContent: task.title }),
        el("td", {}, status),
        el("td", { textContent: task.priority }),
        el("td", {}, assignee),
        el("td", { textContent: task.due_date ? task.due_date.slice(0, 10) : "-" }),
        el("td", {}, isAdmin() ? deleteTaskButton(task) : ""),
      );
      if (String(task.id) === String(highlightId)) row.className = "flash";
      return row;
    }),
  );
  $("task-table").hidden = tasks.length === 0;
  $("task-empty").hidden = tasks.length !== 0;
  $("task-empty").textContent = keyword ? "No tasks match that keyword." : "No tasks yet.";
}

// Only team admins can delete tasks (the API enforces it too).
function deleteTaskButton(task) {
  return el("button", {
    className: "outline secondary danger small",
    textContent: "Delete",
    title: "Delete task",
    onclick: async () => {
      if (!confirm(`Delete task "${task.title}"?`)) return;
      try {
        await api("DELETE", `/api/tasks/${task.id}`);
        await loadTasks();
      } catch (error) {
        report(error);
      }
    },
  });
}

// Keyword search: wait for a pause in typing before querying.
let searchTimer;
$("task-search").addEventListener("input", (event) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    state.keyword = event.target.value;
    loadTasks().catch(report);
  }, 300);
});

$("new-task-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  try {
    await api("POST", `/api/projects/${state.projectId}/tasks`, {
      title: form.get("title"),
      priority: form.get("priority"),
      assignee_id: form.get("assignee_id") || null,
    });
    event.target.reset();
    // The WebSocket event also refreshes the list; refetch here in case it is offline.
    await loadTasks();
  } catch (error) {
    report(error);
  }
});

// ---- live updates (WebSocket) ---------------------------------------------
// Protocol (see README): send auth, wait for "authenticated", send subscribe.
// Events carry IDs only and are not replayed, so after every (re)connect we
// refetch the task list.
const live = {
  socket: null,
  wanted: null, // project we want to be subscribed to
  retry: 0,
  timer: null,

  setStatus(on) {
    const badge = $("live-status");
    badge.textContent = on ? "live" : "offline";
    badge.className = `badge ${on ? "on" : "off"}`;
  },

  subscribe(projectId) {
    this.wanted = projectId;
    if (this.socket?.readyState === WebSocket.OPEN && this.ready) {
      this.socket.send(JSON.stringify({ type: "subscribe", project_id: String(projectId) }));
    } else if (!this.socket) {
      this.connect();
    }
  },

  unsubscribe() {
    this.wanted = null;
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify({ type: "unsubscribe" }));
    }
  },

  connect() {
    if (!state.token || this.socket) return;
    const scheme = location.protocol === "https:" ? "wss" : "ws";
    const socket = new WebSocket(`${scheme}://${location.host}`);
    this.socket = socket;
    this.ready = false;

    socket.onopen = () => socket.send(JSON.stringify({ type: "auth", token: state.token }));

    socket.onmessage = (message) => {
      let data;
      try {
        data = JSON.parse(message.data);
      } catch {
        return;
      }
      switch (data.type) {
        case "authenticated":
          this.ready = true;
          this.retry = 0;
          this.setStatus(true);
          if (this.wanted) {
            socket.send(JSON.stringify({ type: "subscribe", project_id: String(this.wanted) }));
          }
          break;
        case "subscribed":
          loadTasks().catch(report); // recover anything missed while disconnected
          break;
        case "error":
          toast(`Live updates: ${data.error}`);
          break;
        default:
          if (data.op) this.onTaskEvent(data);
      }
    };

    socket.onclose = () => {
      this.socket = null;
      this.ready = false;
      this.setStatus(false);
      if (!state.token) return;
      const delay = Math.min(30000, 1000 * 2 ** this.retry++);
      this.timer = setTimeout(() => this.connect(), delay);
    };
  },

  close() {
    clearTimeout(this.timer);
    this.wanted = null;
    const socket = this.socket;
    this.socket = null;
    this.setStatus(false);
    if (socket) {
      socket.onclose = null;
      socket.close();
    }
  },

  onTaskEvent(event) {
    const verb = { INSERT: "created", UPDATE: "updated", DELETE: "deleted" }[event.op] ?? "changed";
    toast(`Task #${event.task_id} ${verb}`);
    if (String(event.project_id) === String(state.projectId)) {
      loadTasks(event.op === "DELETE" ? undefined : event.task_id).catch(report);
    }
  },
};

// ---- admin data viewer -----------------------------------------------------
function setTab(tab) {
  state.tab = tab;
  for (const name of ["tasks", "members", "data"]) {
    $(`${name}-view`).hidden = tab !== name;
    $(`tab-${name}`).className = tab === name ? "active" : "outline";
  }
}

$("tab-tasks").addEventListener("click", () => setTab("tasks"));
$("tab-members").addEventListener("click", async () => {
  setTab("members");
  await renderMembers().catch(report);
});
$("tab-data").addEventListener("click", async () => {
  setTab("data");
  await loadTableList().catch(report);
});

// ---- members tab: change roles, add people ---------------------------------
async function renderMembers() {
  await loadMembers();
  $("members-note").textContent = isSiteAdmin()
    ? "As a site admin you can change roles and add users in any team."
    : canManageMembers()
      ? "Team admins can change roles and add members by email. A team always keeps at least one admin."
      : "Members of this team. Only team admins can change roles.";

  $("members-table").tBodies[0].replaceChildren(
    ...state.members.map((m) => {
      const role = el(
        "select",
        {},
        el("option", { value: "member", textContent: "member" }),
        el("option", { value: "admin", textContent: "admin" }),
      );
      role.value = m.role;
      role.addEventListener("change", async () => {
        try {
          await api("PATCH", `/api/teams/${state.teamId}/members/${m.id}`, { role: role.value });
          toast(`${m.username} is now ${role.value}`);
          await loadTeams(); // our own role may have changed
        } catch (error) {
          report(error);
          role.value = m.role;
        }
      });
      return el(
        "tr",
        {},
        el("td", { textContent: m.username }),
        el("td", { textContent: m.email }),
        el("td", canManageMembers() ? {} : { textContent: m.role }, ...(canManageMembers() ? [role] : [])),
      );
    }),
  );

  // Team admins and site admins can add by email.
  $("add-member-email-form").hidden = !canManageMembers();

  // Only site admins can list all users, so only they get the picker.
  const form = $("add-member-form");
  form.hidden = !isSiteAdmin();
  if (isSiteAdmin()) {
    const { users } = await api("GET", "/api/site-admin/users");
    const inTeam = new Set(state.members.map((m) => String(m.id)));
    const select = $("add-member-user");
    select.replaceChildren(
      ...users
        .filter((u) => !inTeam.has(String(u.id)))
        .map((u) => el("option", { value: u.id, textContent: `${u.username} (${u.email})` })),
    );
    form.querySelector("button").disabled = select.options.length === 0;
  }
}

$("add-member-email-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    await api("POST", `/api/teams/${state.teamId}/members`, {
      email: new FormData(event.target).get("email"),
    });
    event.target.reset();
    toast("Member added");
    await renderMembers();
  } catch (error) {
    report(error);
  }
});

$("add-member-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    await api("POST", `/api/teams/${state.teamId}/members`, {
      userId: new FormData(event.target).get("userId"),
    });
    await renderMembers();
  } catch (error) {
    report(error);
  }
});

async function loadTableList() {
  const { tables } = await api("GET", `/api/admin/teams/${state.teamId}/tables`);
  const select = $("table-select");
  const previous = select.value;
  select.replaceChildren(...tables.map((t) => el("option", { value: t, textContent: t })));
  if (tables.includes(previous)) select.value = previous;
  state.page.offset = 0;
  await loadTable();
}

async function loadTable() {
  const { limit, offset } = state.page;
  const name = $("table-select").value;
  const data = await api(
    "GET",
    `/api/admin/teams/${state.teamId}/tables/${name}?limit=${limit}&offset=${offset}`,
  );
  state.page.count = data.rows.length;
  const columns = data.rows[0] ? Object.keys(data.rows[0]) : [];
  const table = $("data-table");
  table.tHead.replaceChildren(el("tr", {}, ...columns.map((c) => el("th", { textContent: c }))));
  table.tBodies[0].replaceChildren(
    ...data.rows.map((row) =>
      el("tr", {}, ...columns.map((c) => el("td", { textContent: row[c] ?? "" }))),
    ),
  );
  $("page-info").textContent = data.rows.length
    ? `rows ${offset + 1}-${offset + data.rows.length}`
    : "no rows";
  $("page-prev").disabled = offset === 0;
  $("page-next").disabled = data.rows.length < limit;
}

$("table-select").addEventListener("change", () => {
  state.page.offset = 0;
  loadTable().catch(report);
});
$("page-prev").addEventListener("click", () => {
  state.page.offset = Math.max(0, state.page.offset - state.page.limit);
  loadTable().catch(report);
});
$("page-next").addEventListener("click", () => {
  state.page.offset += state.page.limit;
  loadTable().catch(report);
});

// ---- start -----------------------------------------------------------------
async function start() {
  showView();
  if (!state.token) return;
  $("whoami").textContent = state.user?.username ?? "";
  $("delete-account").hidden = isSiteAdmin(); // site admin accounts are managed by the deployment
  setTab("tasks");
  live.connect();
  await loadTeams().catch(report);
}

start();
