const $ = (id) => document.getElementById(id);
const STATUSES = ["todo", "in_progress", "done"];
const PRIORITIES = ["low", "medium", "high", "urgent"];
const FIELDS = ["title", "description", "status", "priority", "assignee_id", "due_date"];
// A due date is a calendar date, not an instant to convert between time zones.
const dueDate = (value) => value ? value.slice(0, 10) : "";

export function initTask({ api, state, el, report }) {
  const editor = $("task-edit-form");
  const isAdmin = () => state.teams.find((team) => team.id === state.teamId)?.role === "admin";
  let projectVersion = 0;
  let listRequest = 0;
  let editRequest = 0;
  let editing = null;
  let searchTimer;
  let assigneeFilter = "";

  function active(projectId = state.projectId, token = state.token) {
    return Boolean(projectId && token) && state.projectId === projectId && state.token === token &&
      state.tab === "tasks" && $("account-view").hidden;
  }

  function fillAssignees(select, value = "", all = false) {
    select.replaceChildren(el("option", { value: "", textContent: all ? "All assignees" : "Unassigned" }),
      ...state.members.map((member) => el("option", { value: member.id, textContent: member.username })));
    if (!all && value && !state.members.some((member) => String(member.id) === String(value))) {
      select.append(el("option", { value, textContent: `User #${value} (not in team)`, disabled: true }));
    }
    select.value = value == null ? "" : String(value);
  }

  function refreshMembers() {
    fillAssignees($("new-task-assignee"), $("new-task-assignee").value);
    fillAssignees($("task-assignee-filter"), assigneeFilter, true);
    if (!$("task-assignee-filter").value) assigneeFilter = "";
    fillAssignees(editor.elements.assignee_id, editor.elements.assignee_id.value);
  }

  function closeEditor() {
    editRequest++;
    editing = null;
    editor.hidden = true;
    editor.reset();
    $("task-edit-fields").disabled = true;
    $("task-edit-save").disabled = true;
  }

  function pause() {
    clearTimeout(searchTimer);
    listRequest++;
    if (!editing && !editor.hidden) closeEditor();
  }

  function renderProject() {
    pause();
    projectVersion++;
    closeEditor();
    state.keyword = "";
    assigneeFilter = "";
    $("task-search").value = "";
    $("new-task-form").reset();
    refreshMembers();
    $("task-error").textContent = "";
    $("project-title").textContent = state.projectId ? state.projectName : "Select a project";
    $("project-description").textContent = state.projectId ? state.projectDescription || "" : "";
    $("project-description").hidden = !state.projectDescription || !state.projectId;
    $("task-filters").hidden = !state.projectId;
    $("new-task-form").hidden = !state.projectId;
    $("task-table").hidden = !state.projectId;
    $("task-empty").hidden = true;
    $("task-list").replaceChildren();
  }

  async function patchCell(task, field, control, previous) {
    const projectId = state.projectId;
    const token = state.token;
    control.disabled = true;
    try {
      await api("PATCH", `/api/tasks/${task.id}`, { [field]: control.value || null });
      if (active(projectId, token)) await load().catch(report);
    } catch (error) {
      control.value = previous ?? "";
      report(error);
    } finally { control.disabled = false; }
  }

  function choice(task, field, options) {
    const select = el("select", { title: field });
    select.setAttribute("aria-label", field);
    if (field === "assignee_id") fillAssignees(select, task[field]);
    else {
      select.replaceChildren(...options.map((value) => el("option", { value, textContent: value })));
      select.value = task[field];
    }
    select.addEventListener("change", () => patchCell(task, field, select, task[field]));
    return select;
  }

  async function load(highlightId) {
    if (!active()) return;
    const request = ++listRequest;
    const projectId = state.projectId;
    const token = state.token;
    const query = new URLSearchParams();
    if (state.keyword?.trim()) query.set("keyword", state.keyword.trim());
    if (assigneeFilter) query.set("assignee_id", assigneeFilter);
    const tasks = await api("GET", `/api/projects/${projectId}/tasks${query.size ? `?${query}` : ""}`);
    if (request !== listRequest || !active(projectId, token)) return;
    const focused = document.activeElement;
    if (focused?.type === "date" && $("task-list").contains(focused)) return;
    $("task-list").replaceChildren(...tasks.flatMap((task) => {
      const date = el("input", { type: "date", min: "0001-01-01", max: "9999-12-31", value: dueDate(task.due_date), title: "Due date" });
      date.addEventListener("blur", () => {
        if (date.disabled) return;
        if (!date.checkValidity()) { date.reportValidity(); return; }
        if (date.value !== dueDate(task.due_date)) return patchCell(task, "due_date", date, dueDate(task.due_date));
        return load().catch(report);
      });
      date.addEventListener("keydown", (event) => {
        if (event.key === "Enter") { event.preventDefault(); date.blur(); }
      });
      const title = el("button", { type: "button", className: "task-title outline secondary", textContent: task.title,
        title: "View and edit task", onclick: () => openTask(task.id) });
      const actions = el("td");
      if (isAdmin()) actions.append(el("button", { type: "button", className: "outline secondary danger small", textContent: "Delete",
        onclick: async () => {
          if (!confirm(`Delete task "${task.title}"?`)) return;
          try {
            await api("DELETE", `/api/tasks/${task.id}`);
            if (active(projectId, token)) {
              if (String(editing?.id) === String(task.id)) closeEditor();
              await load();
            }
          } catch (error) { report(error); }
        },
      }));
      const row = el("tr", {}, el("td", {}, title, el("p", { className: "task-description", textContent: task.description || "", hidden: !task.description })), el("td", {}, choice(task, "status", STATUSES)),
        el("td", {}, choice(task, "priority", PRIORITIES)), el("td", {}, choice(task, "assignee_id")), el("td", {}, date), actions);
      if (String(task.id) === String(highlightId)) row.className = "flash";
      const createdDate = task.created_at ? new Date(task.created_at) : null;
      const created = createdDate && !Number.isNaN(createdDate.getTime())
        ? createdDate.toLocaleString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }) : "Date unavailable";
      const metadata = el("tr", { className: "task-created" }, el("td", { colSpan: 6 },
        el("small", { textContent: `Created by ${creator(task)} · ${created}` })));
      return [row, metadata];
    }));
    $("task-table").hidden = false;
    $("task-empty").hidden = tasks.length !== 0;
    $("task-empty").textContent = query.size ? "No tasks match these filters." : "No tasks yet.";
  }

  function creator(task) {
    const member = state.members.find((member) => String(member.id) === String(task.created_by));
    if (member?.username) return member.username;
    if (task.created_by != null && String(state.user?.id) === String(task.created_by) && state.user?.username) return state.user.username;
    return task.created_by == null ? "Deleted user" : "Unknown user";
  }

  function changes() {
    if (!editing) return {};
    const form = new FormData(editor);
    return Object.fromEntries(FIELDS.flatMap((field) => {
      const value = form.get(field) || (["assignee_id", "due_date"].includes(field) ? null : "");
      const original = field === "due_date" ? dueDate(editing[field]) || null
        : field === "assignee_id" ? editing[field] == null ? null : String(editing[field]) : editing[field] ?? "";
      return value === original ? [] : [[field, value]];
    }));
  }
  function updateSave() { $("task-edit-save").disabled = !editing || !Object.keys(changes()).length; }
  editor.addEventListener("input", updateSave);
  editor.addEventListener("change", updateSave);
  $("task-edit-cancel").addEventListener("click", closeEditor);

  async function openTask(taskId) {
    closeEditor();
    const request = editRequest;
    const projectId = state.projectId;
    const token = state.token;
    editor.hidden = false;
    $("task-error").textContent = "";
    try {
      const task = await api("GET", `/api/tasks/${taskId}`);
      if (request !== editRequest || !active(projectId, token)) return;
      editing = task;
      fillAssignees(editor.elements.assignee_id, task.assignee_id);
      for (const field of FIELDS) editor.elements[field].value = field === "due_date" ? dueDate(task[field]) : task[field] ?? "";
      const author = creator(task);
      const timestamp = (value) => {
        const date = value ? new Date(value) : null;
        return date && !Number.isNaN(date.getTime()) ? date.toLocaleString(undefined, { timeZoneName: "short" }) : "—";
      };
      $("task-metadata").textContent = `Created by ${author} · Created ${timestamp(task.created_at)} · Updated ${timestamp(task.updated_at)}`;
      $("task-edit-fields").disabled = false;
      updateSave();
      editor.elements.title.focus();
    } catch (error) {
      if (request === editRequest && active(projectId, token)) $("task-error").textContent = error.message;
    }
  }

  editor.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!editing || $("task-edit-save").disabled || $("task-edit-fields").disabled) return;
    const body = changes();
    const taskId = editing.id;
    const request = editRequest;
    const projectId = state.projectId;
    const token = state.token;
    $("task-edit-fields").disabled = true;
    $("task-error").textContent = "";
    try {
      await api("PATCH", `/api/tasks/${taskId}`, body);
      if (request === editRequest && active(projectId, token)) {
        closeEditor();
        await load().catch(report);
      }
    } catch (error) {
      if (request === editRequest && active(projectId, token)) $("task-error").textContent = error.message;
    } finally {
      if (request === editRequest) { $("task-edit-fields").disabled = false; updateSave(); }
    }
  });

  $("task-search").addEventListener("input", (event) => {
    clearTimeout(searchTimer);
    state.keyword = event.target.value;
    listRequest++;
    searchTimer = setTimeout(() => load().catch(report), 300);
  });
  $("task-assignee-filter").addEventListener("change", (event) => {
    clearTimeout(searchTimer);
    assigneeFilter = event.target.value;
    return load().catch(report);
  });
  $("task-description-toggle").addEventListener("click", () => {
    const description = $("task-create-description");
    description.hidden = !description.hidden;
    $("task-description-toggle").setAttribute("aria-expanded", String(!description.hidden));
    if (!description.hidden) description.focus();
  });
  $("new-task-form").addEventListener("reset", () => {
    $("task-create-description").hidden = true;
    $("task-description-toggle").setAttribute("aria-expanded", "false");
  });
  $("new-task-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = event.target.querySelector('button[type="submit"]');
    if (button.disabled || !active()) return;
    const form = new FormData(event.target);
    const projectId = state.projectId;
    const token = state.token;
    const version = projectVersion;
    button.disabled = true;
    try {
      await api("POST", `/api/projects/${projectId}/tasks`, Object.fromEntries(FIELDS.map((field) =>
        [field, form.get(field) || (["assignee_id", "due_date"].includes(field) ? null : "")])));
      if (version === projectVersion && active(projectId, token)) {
        event.target.reset();
        refreshMembers();
        await load();
      }
    } catch (error) { report(error); }
    finally { button.disabled = false; }
  });

  function onTaskEvent(event) {
    if (event.op === "DELETE" && String(event.task_id) === String(editing?.id)) {
      closeEditor();
      $("task-error").textContent = "This task was deleted.";
    }
  }
  return { load, renderProject, refreshMembers, pause, onTaskEvent };
}
