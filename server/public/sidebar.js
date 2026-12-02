const $ = (id) => document.getElementById(id);

export function initSidebar({ api, state, el, report, onProject, onTeam, onNewProject, onDeleteTeam, onProjectInfo, onDeleteProject }) {
  const expanded = new Set();
  const projects = new Map();
  let version = 0;
  let menuTeamId = null;
  let menuProject = null;
  let menuButton = null;

  function closeMenu(focus = false) {
    $("team-menu").hidden = true;
    if (focus) menuButton?.focus();
    menuTeamId = null;
    menuProject = null;
  }

  function openMenu(event, team, button) {
    event.preventDefault();
    event.stopPropagation();
    closeMenu();
    menuTeamId = team.id;
    $("team-information").hidden = false;
    $("project-information").hidden = true;
    $("project-menu-delete").hidden = true;
    $("team-menu").setAttribute("aria-label", "Team actions");
    menuButton = button;
    $("team-menu-project").hidden = team.role !== "admin";
    $("team-menu-delete").hidden = team.role !== "admin";
    const menu = $("team-menu");
    const rect = button.getBoundingClientRect();
    menu.hidden = false;
    menu.style.left = `${Math.max(0, Math.min(event.type === "contextmenu" ? event.clientX : rect.left, innerWidth - menu.offsetWidth))}px`;
    menu.style.top = `${Math.max(0, Math.min(event.type === "contextmenu" ? event.clientY : rect.bottom, innerHeight - menu.offsetHeight))}px`;
    $("team-information").focus();
  }

  function openProjectMenu(event, team, project, button) {
    openMenu(event, team, button);
    menuProject = project;
    $("team-information").hidden = true;
    $("team-menu-project").hidden = true;
    $("team-menu-delete").hidden = true;
    $("project-information").hidden = false;
    $("project-menu-delete").hidden = team.role !== "admin";
    const menu = $("team-menu");
    menu.setAttribute("aria-label", "Project actions");
    menu.style.left = `${Math.max(0, Math.min(event.clientX, innerWidth - menu.offsetWidth))}px`;
    menu.style.top = `${Math.max(0, Math.min(event.clientY, innerHeight - menu.offsetHeight))}px`;
    $("project-information").focus();
  }
  $("project-information").addEventListener("click", () => {
    const teamId = menuTeamId;
    const project = menuProject;
    closeMenu(true);
    return onProjectInfo(teamId, project).catch(report);
  });
  $("project-menu-delete").addEventListener("click", () => {
    const teamId = menuTeamId;
    const project = menuProject;
    closeMenu(true);
    onDeleteProject(teamId, project);
  });

  $("team-information").addEventListener("click", () => {
    const teamId = menuTeamId;
    closeMenu(true);
    return onTeam(teamId).catch(report);
  });
  $("team-menu-project").addEventListener("click", () => {
    const teamId = menuTeamId;
    closeMenu(true);
    onNewProject(teamId);
  });
  $("team-menu-delete").addEventListener("click", () => {
    const teamId = menuTeamId;
    closeMenu(true);
    onDeleteTeam(teamId);
  });
  document.addEventListener("click", (event) => {
    if (!$("team-menu").contains(event.target)) closeMenu();
  });
  document.addEventListener("keydown", (event) => {
    if ($("team-menu").hidden) return;
    if (event.key === "Escape") {
      event.preventDefault();
      closeMenu(true);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const items = [...$("team-menu").querySelectorAll("button")].filter((item) => !item.hidden);
      const index = items.indexOf(document.activeElement);
      items[(index + (event.key === "ArrowDown" ? 1 : items.length - 1)) % items.length].focus();
    }
  });
  document.addEventListener("focusin", (event) => {
    if (!$("team-menu").hidden && !$("team-menu").contains(event.target)) closeMenu();
  });

  async function loadProjects(teamId, refresh = false) {
    const team = state.teams.find((t) => t.id === teamId);
    if (!team?.role) return []; // Site admins outside a team have no project access.
    if (refresh || projects.get(teamId)?.error) projects.delete(teamId);
    if (projects.has(teamId)) return projects.get(teamId).promise;
    const entry = { items: null, error: "", promise: null };
    const requestVersion = version;
    projects.set(teamId, entry);
    entry.promise = api("GET", `/api/projects?team_id=${teamId}`)
      .then((items) => { entry.items = items; return items; })
      .catch((error) => {
        if (requestVersion === version) {
          entry.error = "Could not load projects. Collapse and expand to retry.";
          report(error);
        }
      })
      .finally(() => { if (requestVersion === version) render(); });
    render();
    return entry.promise;
  }

  function render() {
    const focusKey = document.activeElement?.getAttribute("data-sidebar-key");
    closeMenu();
    $("team-tree").replaceChildren(...state.teams.map((team) => {
      const details = el("details", { open: expanded.has(team.id) });
      const summary = el("summary", { textContent: team.name });
      summary.setAttribute("data-sidebar-key", `team-${team.id}`);
      const row = el("div", { className: "team-row" }, details);
      row.addEventListener("contextmenu", (event) => openMenu(event, team, summary));
      const children = el("ul", { className: "plain project-children" });
      const entry = projects.get(team.id);
      if (!team.role) {
        children.append(el("li", { className: "muted", textContent: "You are not a member of this team." }));
      } else if (entry?.items) {
        for (const project of entry.items) {
          const button = el("button", {
            type: "button", className: "project-button outline secondary", textContent: project.name,
            onclick: () => onProject(team.id, project).catch(report),
          });
          button.addEventListener("contextmenu", (event) => openProjectMenu(event, team, project, button));
          button.setAttribute("data-sidebar-key", `project-${team.id}-${project.id}`);
          if (state.teamId === team.id && state.projectId === project.id) button.setAttribute("aria-current", "page");
          children.append(el("li", {}, button));
        }
        if (!entry.items.length) children.append(el("li", { textContent: "No projects yet." }));
      } else {
        children.append(el("li", { textContent: entry?.error || "Loading projects…" }));
      }
      details.append(summary, children);
      details.addEventListener("toggle", () => {
        if (!details.isConnected || details.open === expanded.has(team.id)) return;
        if (details.open) {
          expanded.add(team.id);
          loadProjects(team.id, Boolean(projects.get(team.id)?.error));
        } else {
          expanded.delete(team.id);
        }
      });
      return el("li", {}, row);
    }));
    if (!state.teams.length) $("team-tree").append(el("li", { textContent: "No teams yet." }));
    if (focusKey) $("team-tree").querySelector(`[data-sidebar-key="${focusKey}"]`)?.focus();
  }

  async function loadTeams() {
    const token = state.token;
    const requestVersion = ++version;
    const { teams } = await api("GET", "/api/teams");
    let allTeams = teams;
    if (state.user?.is_site_admin) {
      const all = await api("GET", "/api/site-admin/teams");
      const own = new Map(teams.map((team) => [team.id, team]));
      allTeams = all.teams.map((team) => own.get(team.id) ?? { ...team, role: null });
    }
    if (token !== state.token || requestVersion !== version) return;
    state.teams = allTeams;
    for (const id of projects.keys()) {
      if (!allTeams.some((team) => team.id === id && team.role)) projects.delete(id);
    }
    for (const id of expanded) if (!allTeams.some((team) => team.id === id)) expanded.delete(id);
    if (state.teamId === null) state.teamId = allTeams[0]?.id ?? null;
    render();
    await Promise.all([...expanded].map((id) => loadProjects(id)));
    if (token === state.token && requestVersion === version) render();
  }

  function removeTeam(teamId) {
    state.teams = state.teams.filter((team) => team.id !== teamId);
    projects.delete(teamId);
    expanded.delete(teamId);
    render();
  }

  function reset() {
    version++;
    expanded.clear();
    projects.clear();
    closeMenu();
    $("team-tree").replaceChildren();
  }

  return { loadTeams, loadProjects, render, reset, openMenu, removeTeam };
}
