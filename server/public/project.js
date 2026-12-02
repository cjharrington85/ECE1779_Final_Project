const $ = (id) => document.getElementById(id);

export function initProject({ api, state, sidebar, toast, onUpdated, onDeleted }) {
  let project = null;
  let request = 0;
  let saving = false;
  let deletion = null;
  const form = $("project-info-form");
  const canEdit = () => state.teams.find((team) => team.id === state.teamId)?.role === "admin";

  function updateSave() {
    form.elements.name.readOnly = !project || !canEdit() || saving;
    form.elements.description.readOnly = !project || !canEdit() || saving;
    $("project-info-save").hidden = !canEdit();
    $("project-info-save").disabled = !project || !canEdit() || saving ||
      (form.elements.name.value === project.name && form.elements.description.value === (project.description || ""));
  }
  form.addEventListener("input", updateSave);

  async function render(teamId, projectId) {
    const version = ++request;
    const token = state.token;
    project = null;
    form.reset();
    updateSave();
    $("project-info-error").textContent = "";
    $("project-info-team").textContent = state.teams.find((team) => team.id === teamId)?.name || "";
    $("project-role").textContent = state.teams.find((team) => team.id === teamId)?.role || "—";
    $("project-info-created").textContent = "—";
    try {
      const data = await api("GET", `/api/projects/${projectId}`);
      if (version !== request || token !== state.token || state.projectId !== projectId || state.tab !== "project") return;
      project = data;
      form.elements.name.value = data.name;
      form.elements.description.value = data.description || "";
      const date = data.created_at ? new Date(data.created_at) : null;
      $("project-info-created").textContent = date && !Number.isNaN(date.getTime())
        ? date.toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZoneName: "short" }) : "—";
      updateSave();
    } catch (error) {
      if (version === request && token === state.token) $("project-info-error").textContent = error.message;
    }
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if ($("project-info-save").disabled || !project) return;
    const target = project;
    const version = request;
    const token = state.token;
    const fields = new FormData(form);
    saving = true;
    updateSave();
    $("project-info-error").textContent = "";
    try {
      const updated = await api("PATCH", `/api/projects/${target.id}`, {
        name: fields.get("name"), description: fields.get("description"),
      });
      if (token !== state.token) return;
      if (version === request) {
        project = updated;
        form.elements.name.value = updated.name;
        form.elements.description.value = updated.description || "";
      }
      onUpdated(updated);
      await sidebar.loadProjects(target.team_id, true);
      toast("Project updated");
    } catch (error) {
      if (version === request && token === state.token) $("project-info-error").textContent = error.message;
    } finally {
      saving = false;
      updateSave();
    }
  });

  function confirmDelete(teamId, target) {
    if (state.teams.find((team) => team.id === teamId)?.role !== "admin") return;
    deletion = { teamId, project: target };
    $("delete-project-error").textContent = "";
    $("delete-project-message").textContent = `Delete "${target.name}" and all its tasks? This cannot be undone.`;
    $("delete-project-dialog").showModal();
  }
  $("delete-project-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const target = deletion;
    const token = state.token;
    const button = $("delete-project-confirm");
    if (!target || button.disabled) return;
    button.disabled = true;
    $("delete-project-error").textContent = "";
    try {
      await api("DELETE", `/api/projects/${target.project.id}`);
      if (token !== state.token) return;
      $("delete-project-dialog").close();
      await onDeleted(target.teamId, target.project.id);
      await sidebar.loadProjects(target.teamId, true);
      toast("Project deleted");
    } catch (error) {
      if (token === state.token) $("delete-project-error").textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });

  function reset() {
    request++;
    if ($("delete-project-dialog").open) $("delete-project-dialog").close();
  }
  return { render, confirmDelete, reset };
}
