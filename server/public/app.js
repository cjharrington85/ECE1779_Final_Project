import { initAuth } from "./auth.js";
import { initUser } from "./user.js";
import { initSidebar } from "./sidebar.js";
import { initTeam } from "./team.js";
import { initProject } from "./project.js";
import { initTask } from "./task.js";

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
// Every team member may view the member list; site admins may view any team.
const canViewMembers = () => isMember() || isSiteAdmin();
// Site admins can open teams they do not belong to; those have no role.
const isMember = () => Boolean(currentTeam()?.role);

// ---- auth ------------------------------------------------------------------
const logout = initAuth({ api, state, start, onLogout() {
  navigation++;
  live.close();
  sidebar.reset();
  teamUI.reset();
  projectUI.reset();
  state.teamId = null;
  state.projectId = null;
  taskUI.renderProject();
  resetUserView();
  showView();
} });
const resetUserView = initUser({ api, state, logout, toast });

function showView() {
  const loggedIn = Boolean(state.token);
  $("auth-view").hidden = loggedIn;
  $("app-view").hidden = !loggedIn;
}

// ---- sidebar navigation ----------------------------------------------------
let navigation = 0;
const sidebar = initSidebar({ api, state, el, report,
  onProject: openProject,
  onProjectInfo: openProjectInfo,
  onDeleteProject: (teamId, project) => projectUI.confirmDelete(teamId, project),
  onTeam: openTeam,
  onNewProject: (teamId) => teamUI.newProject(teamId),
  onDeleteTeam: (teamId) => teamUI.confirmDelete(teamId),
});
const taskUI = initTask({ api, state, el, report });
const loadTasks = taskUI.load;

const teamUI = initTeam({ api, state, el, sidebar, report, toast,
  onMembersLoaded: () => taskUI.refreshMembers(),
  onTeamRemoved: async (teamId) => {
    if (state.teamId !== teamId) return;
    navigation++;
    state.teamId = state.teams[0]?.id ?? null;
    await onTeamChanged(state.teamId ? "team" : "tasks");
  },
  onMembershipChanged: async () => {
    if (!state.token) return;
    if (!currentTeam()) {
      state.teamId = state.teams[0]?.id ?? null;
      navigation++;
      await onTeamChanged(state.teamId ? "team" : "tasks");
      return;
    }
    if (!isMember() && state.projectId) {
      navigation++;
      await onTeamChanged(state.teamId ? "team" : "tasks");
      return;
    }
    updateTeamPermissions();
    if (state.tab === "team") await teamUI.render();
    else if (state.tab === "project" && state.projectId) await projectUI.render(state.teamId, state.projectId);
    else {
      await teamUI.loadMembers();
      if (state.tab === "tasks" && state.projectId) await loadTasks();
    }
  },
});

const projectUI = initProject({ api, state, sidebar, toast,
  onUpdated: (project) => {
    if (state.projectId !== project.id) return;
    state.projectName = project.name;
    state.projectDescription = project.description;
    if (state.tab === "tasks") {
      $("project-title").textContent = project.name;
      $("project-description").textContent = project.description || "";
      $("project-description").hidden = !project.description;
    }
  },
  onDeleted: async (teamId, projectId) => {
    if (state.projectId !== projectId) return;
    navigation++;
    await onTeamChanged("team");
  },
});

async function openProjectInfo(teamId, project) {
  const version = ++navigation;
  resetUserView();
  state.teamId = teamId;
  await onTeamChanged("project");
  if (version !== navigation || !state.token) return;
  state.projectId = project.id;
  state.projectName = project.name;
  state.projectDescription = project.description;
  sidebar.render();
  await projectUI.render(teamId, project.id);
}

async function openProject(teamId, project) {
  const request = ++navigation;
  resetUserView();
  state.teamId = teamId;
  await onTeamChanged("tasks");
  if (request !== navigation || !state.token) return;
  await selectProject(project);
}

async function openTeam(teamId) {
  navigation++;
  resetUserView();
  state.teamId = teamId;
  await onTeamChanged("team");
}

async function loadTeams() {
  const request = ++navigation;
  await sidebar.loadTeams();
  if (request === navigation && state.token) {
    if (!currentTeam()) state.teamId = state.teams[0]?.id ?? null;
    await onTeamChanged();
  }
}

async function onTeamChanged(tab = state.tab) {
  const request = navigation;
  const teamId = state.teamId;
  state.projectId = null;
  live.unsubscribe();
  setTab(tab);
  sidebar.render();
  updateTeamPermissions();
  taskUI.renderProject();
  if (state.tab === "team") await teamUI.render();
  else await teamUI.loadMembers();
  if (request !== navigation || teamId !== state.teamId || !state.token) return;
}

function updateTeamPermissions() {
  $("team-title").textContent = currentTeam()?.name ?? "Teams";
  if (state.tab === "team" && !canViewMembers()) setTab("tasks");
  if (!isMember() && canViewMembers() && state.tab === "tasks") setTab("team");
}

$("account-settings").addEventListener("click", () => {
  navigation++;
  teamUI.reset();
  projectUI.reset();
  if (!$("account-view").hidden) taskUI.pause();
  if ($("account-view").hidden && state.tab === "tasks" && state.projectId) live.subscribe(state.projectId);
  else live.unsubscribe();
  if ($("account-view").hidden && state.tab === "team") teamUI.render().catch(report);
  if ($("account-view").hidden && state.tab === "project" && state.projectId) projectUI.render(state.teamId, state.projectId).catch(report);
});
$("home-link").addEventListener("click", () => {
  if (state.tab === "tasks" && state.projectId) live.subscribe(state.projectId);
});

// ---- projects --------------------------------------------------------------
async function selectProject(project) {
  live.unsubscribe();
  state.projectId = project.id;
  state.projectName = project.name;
  state.projectDescription = project.description;
  sidebar.render();
  setTab("tasks");
  taskUI.renderProject();
  await loadTasks();
}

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
    taskUI.onTaskEvent(event);
    const verb = { INSERT: "created", UPDATE: "updated", DELETE: "deleted" }[event.op] ?? "changed";
    toast(`Task #${event.task_id} ${verb}`);
    if (String(event.project_id) === String(state.projectId)) {
      loadTasks(event.op === "DELETE" ? undefined : event.task_id).catch(report);
    }
  },
};

// ---- main views ------------------------------------------------------------
function setTab(tab) {
  if (tab !== "tasks") taskUI.pause();
  if (tab === "tasks" && state.projectId && $("account-view").hidden) live.subscribe(state.projectId);
  else live.unsubscribe();
  state.tab = tab;
  for (const name of ["tasks", "team", "project"]) {
    $(`${name}-view`).hidden = tab !== name;
  }
}

// ---- start -----------------------------------------------------------------
async function start() {
  showView();
  if (!state.token) return;
  resetUserView();
  setTab("tasks");
  live.connect();
  await loadTeams().catch(report);
}

start();
