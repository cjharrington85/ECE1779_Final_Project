const $ = (id) => document.getElementById(id);

export function initTeam({ api, state, el, sidebar, report, toast,
  onMembersLoaded, onMembershipChanged, onTeamRemoved }) {
  const findTeam = (id = state.teamId) => state.teams.find((team) => team.id === id);
  const isSiteAdmin = () => Boolean(state.user?.is_site_admin);
  const canManage = (team) => team?.role === "admin" || isSiteAdmin();
  const dateFormat = new Intl.DateTimeFormat(undefined, {
    year: "numeric", month: "short", day: "numeric",
    hour: "2-digit", minute: "2-digit", hour12: false, timeZoneName: "short",
  });
  function displayTime(value) {
    const date = value ? new Date(value) : null;
    if (!date || Number.isNaN(date.getTime())) return "—";
    return el("time", { dateTime: date.toISOString(), textContent: dateFormat.format(date),
      title: date.toLocaleString(undefined, { timeZoneName: "long" }) });
  }

  let renderVersion = 0;
  let projectTeam, deleteTeam, memberTeam, roleTarget, removeTarget;
  let savingName = false;
  let memberAction = null;
  let memberButton = null;

  function openDialog(id) {
    const dialog = $(id);
    for (const form of dialog.querySelectorAll("form")) form.reset();
    for (const error of dialog.querySelectorAll(".error")) error.textContent = "";
    dialog.showModal();
  }
  for (const button of document.querySelectorAll("[data-close-dialog]")) {
    button.addEventListener("click", () => $(button.dataset.closeDialog).close());
  }

  // Keep validation errors in the dialog and prevent duplicate submissions.
  function submit(formId, errorId, action) {
    $(formId).addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.target;
      const button = form.querySelector('button[type="submit"]');
      if (button.disabled) return;
      const token = state.token;
      button.disabled = true;
      $(errorId).textContent = "";
      try {
        await action(new FormData(form), () => Boolean(token) && token === state.token);
      } catch (error) {
        if (token === state.token) {
          if (form.closest("dialog").open) $(errorId).textContent = error.message;
          else report(error);
        }
      } finally {
        button.disabled = false;
      }
    });
  }

  async function loadMembers(teamId = state.teamId) {
    if (!teamId) { state.members = []; return []; }
    const token = state.token;
    const { members } = await api("GET", `/api/teams/${teamId}/members`);
    if (teamId === state.teamId && token === state.token) {
      state.members = members;
      onMembersLoaded();
    }
    return members;
  }

  async function render() {
    const request = ++renderVersion;
    const team = findTeam();
    const token = state.token;
    $("team-error").textContent = "";
    $("members-table").tBodies[0].replaceChildren();
    if (!team) return;
    $("team-name").value = team.name;
    updateNameSave();
    $("team-created").replaceChildren(displayTime(team.created_at));
    $("team-role").textContent = team.role ?? "Site admin (not a team member)";
    $("add-member").hidden = !canManage(team);
    $("members-note").textContent = isSiteAdmin()
      ? "As a site admin you can change roles and add users in any team."
      : canManage(team)
        ? "Team admins can manage members. A team always keeps at least one admin."
        : "Members of this team. Only team admins can change roles.";
    await loadMembers(team.id).then((members) => {
        if (request !== renderVersion || team.id !== state.teamId || token !== state.token) return;
        $("members-table").tBodies[0].replaceChildren(...members.map((member) => {
          const actions = el("td");
          const row = el("tr", {}, el("td", {}, el("span", { textContent: member.username }),
            el("small", { className: "member-joined" }, "Joined ", displayTime(member.joined_at))),
            el("td", { textContent: member.email }), el("td", { textContent: member.role }), actions);
          if (canManage(team)) {
            const button = el("button", { type: "button", className: "outline secondary small", textContent: "⋯" });
            button.setAttribute("aria-label", `Actions for ${member.username}`);
            button.setAttribute("aria-haspopup", "menu");
            button.setAttribute("aria-expanded", "false");
            button.onclick = (event) => openMemberMenu(event, team, member, button);
            row.addEventListener("contextmenu", (event) => openMemberMenu(event, team, member, button));
            actions.append(button);
          }
          return row;
        }));
      }).catch((error) => {
        if (request === renderVersion && token === state.token) $("team-error").textContent = error.message;
      });
  }

  $("new-team-toggle").addEventListener("click", () => openDialog("new-team-dialog"));
  submit("new-team-form", "new-team-error", async (form, current) => {
    const { team } = await api("POST", "/api/teams", { name: form.get("name") });
    if (!current()) return;
    state.teams.unshift({ ...team, role: "admin" });
    sidebar.render();
    $("new-team-dialog").close();
    toast("Team created");
  });

  function newProject(teamId) {
    projectTeam = findTeam(teamId);
    if (projectTeam?.role !== "admin") return;
    openDialog("new-project-dialog");
    $("new-project-label").textContent = projectTeam.name;
  }
  submit("new-project-form", "new-project-error", async (form, current) => {
    const team = projectTeam;
    await api("POST", "/api/projects", { team_id: team.id, name: form.get("name"), description: form.get("description") || "" });
    if (!current()) return;
    $("new-project-dialog").close();
    await sidebar.loadProjects(team.id, true);
    toast("Project created");
  });

  function updateNameSave() {
    const team = findTeam();
    $("team-name").readOnly = savingName || team?.role !== "admin";
    $("team-name-save").hidden = team?.role !== "admin";
    $("team-name-save").disabled = savingName || team?.role !== "admin" || $("team-name").value === team.name;
  }
  $("team-name-form").addEventListener("input", updateNameSave);
  $("team-name-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const target = findTeam();
    if (target?.role !== "admin" || $("team-name-save").disabled) return;
    const name = new FormData(event.target).get("name");
    const token = state.token;
    savingName = true;
    updateNameSave();
    $("team-error").textContent = "";
    try {
      const { team } = await api("PATCH", `/api/teams/${target.id}`, { name });
      if (token !== state.token) return;
      const stored = findTeam(target.id);
      if (stored) Object.assign(stored, team);
      sidebar.render();
      if (state.teamId === target.id) {
        $("team-title").textContent = team.name;
        $("team-name").value = team.name;
      }
      toast("Team updated");
    } catch (error) {
      if (token === state.token && state.teamId === target.id) $("team-error").textContent = error.message;
    } finally {
      savingName = false;
      updateNameSave();
    }
  });

  function confirmDelete(teamId) {
    deleteTeam = findTeam(teamId);
    if (deleteTeam?.role !== "admin") return;
    openDialog("delete-team-dialog");
    $("delete-team-message").textContent = `Delete "${deleteTeam.name}" and its projects and tasks? This cannot be undone.`;
  }
  submit("delete-team-form", "delete-team-error", async (_form, current) => {
    const team = deleteTeam;
    await api("DELETE", `/api/teams/${team.id}`);
    if (!current()) return;
    sidebar.removeTeam(team.id);
    $("delete-team-dialog").close();
    await onTeamRemoved(team.id);
  });

  async function refreshMembership() {
    await sidebar.loadTeams();
    await onMembershipChanged();
  }
  $("add-member").addEventListener("click", async () => {
    memberTeam = findTeam();
    if (!canManage(memberTeam)) return;
    const team = memberTeam;
    const token = state.token;
    openDialog("add-member-dialog");
    $("add-member-form").hidden = !isSiteAdmin();
    if (!isSiteAdmin()) return;
    const button = $("add-member-form").querySelector('button[type="submit"]');
    button.disabled = true;
    $("add-member-user").replaceChildren();
    try {
      const [members, { users }] = await Promise.all([loadMembers(team.id), api("GET", "/api/site-admin/users")]);
      if (token !== state.token || memberTeam !== team || !$("add-member-dialog").open) return;
      const inTeam = new Set(members.map((member) => String(member.id)));
      $("add-member-user").replaceChildren(...users.filter((user) => !inTeam.has(String(user.id)))
        .map((user) => el("option", { value: user.id, textContent: `${user.username} (${user.email})` })));
      button.disabled = $("add-member-user").options.length === 0;
    } catch (error) {
      if (token === state.token) $("add-member-error").textContent = error.message;
    }
  });
  for (const [formId, field] of [["add-member-email-form", "email"], ["add-member-form", "userId"]]) {
    submit(formId, "add-member-error", async (form, current) => {
      const team = memberTeam;
      await api("POST", `/api/teams/${team.id}/members`, { [field]: form.get(field) });
      if (!current()) return;
      $("add-member-dialog").close();
      await refreshMembership();
      toast("Member added");
    });
  }

  function closeMemberMenu(focus = false) {
    $("member-menu").hidden = true;
    memberButton?.setAttribute("aria-expanded", "false");
    if (focus) memberButton?.focus();
  }
  function openMemberMenu(event, team, member, button) {
    event.preventDefault();
    event.stopPropagation();
    closeMemberMenu();
    memberAction = { teamId: team.id, member };
    memberButton = button;
    button.setAttribute("aria-expanded", "true");
    $("member-remove").hidden = team.role !== "admin";
    const menu = $("member-menu");
    const rect = button.getBoundingClientRect();
    menu.hidden = false;
    menu.style.left = `${Math.max(0, Math.min(event.type === "contextmenu" ? event.clientX : rect.left, innerWidth - menu.offsetWidth))}px`;
    menu.style.top = `${Math.max(0, Math.min(event.type === "contextmenu" ? event.clientY : rect.bottom, innerHeight - menu.offsetHeight))}px`;
    $("member-change-role").focus();
  }
  document.addEventListener("click", (event) => {
    if (!$("member-menu").contains(event.target)) closeMemberMenu();
  });
  document.addEventListener("focusin", (event) => {
    if (!$("member-menu").contains(event.target)) closeMemberMenu();
  });
  document.addEventListener("keydown", (event) => {
    if ($("member-menu").hidden) return;
    if (event.key === "Escape") {
      event.preventDefault();
      closeMemberMenu(true);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const items = [...$("member-menu").querySelectorAll("button")].filter((item) => !item.hidden);
      const index = items.indexOf(document.activeElement);
      items[(index + (event.key === "ArrowDown" ? 1 : items.length - 1)) % items.length].focus();
    }
  });
  $("member-change-role").addEventListener("click", () => {
    roleTarget = memberAction;
    closeMemberMenu(true);
    openDialog("member-role-dialog");
    $("member-role-name").textContent = roleTarget.member.username;
    $("member-role-form").elements.role.value = roleTarget.member.role;
  });
  submit("member-role-form", "member-role-error", async (form, current) => {
    const { teamId, member } = roleTarget;
    await api("PATCH", `/api/teams/${teamId}/members/${member.id}`, { role: form.get("role") });
    if (!current()) return;
    $("member-role-dialog").close();
    await refreshMembership();
  });
  $("member-remove").addEventListener("click", () => {
    removeTarget = memberAction;
    closeMemberMenu(true);
    openDialog("remove-member-dialog");
    $("remove-member-message").textContent = `Remove ${removeTarget.member.username} from this team?`;
  });
  submit("remove-member-form", "remove-member-error", async (_form, current) => {
    const { teamId, member } = removeTarget;
    await api("DELETE", `/api/teams/${teamId}/members/${member.id}`);
    if (!current()) return;
    $("remove-member-dialog").close();
    await refreshMembership();
  });

  function reset() {
    renderVersion++;
    closeMemberMenu();
    for (const dialog of document.querySelectorAll(".team-dialog")) if (dialog.open) dialog.close();
  }
  return { render, loadMembers, newProject, confirmDelete, reset };
}
