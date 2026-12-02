const $ = (id) => document.getElementById(id);

export function initUser({ api, state, logout, toast }) {
  let profileRequest = 0;

  function resetUserView() {
    profileRequest++;
    $("account-view").hidden = true;
    $("account-settings").setAttribute("aria-pressed", "false");
    $("main-view").hidden = false;
    $("profile-form").reset();
    $("profile-fields").disabled = true;
    $("profile-save").disabled = true;
    $("password-form").reset();
    if ($("password-dialog").open) $("password-dialog").close();
    $("password-form").elements.confirmPassword.setCustomValidity("");
    $("account-error").textContent = "";
    if ($("delete-dialog").open) $("delete-dialog").close();
    $("delete-form").reset();
  }

  function displayProfile(user) {
    // Profile responses omit the site admin flag supplied at login.
    state.user = { ...state.user, ...user };
    sessionStorage.setItem("user", JSON.stringify(state.user));
    const form = $("profile-form");
    form.elements.username.value = user.username;
    form.elements.email.value = user.email;
    $("profile-fields").disabled = false;
    updateSaveButton();
  }

  function updateSaveButton() {
    const form = $("profile-form");
    $("profile-save").disabled = $("profile-fields").disabled ||
      (form.elements.username.value === state.user?.username &&
       form.elements.email.value === state.user?.email);
  }

  $("profile-form").addEventListener("input", updateSaveButton);

  $("home-link").addEventListener("click", (event) => {
    event.preventDefault();
    resetUserView();
  });

  $("account-settings").addEventListener("click", async () => {
    const wasOpen = !$("account-view").hidden;
    resetUserView();
    if (wasOpen) return;
    const request = profileRequest;
    const token = state.token;
    $("main-view").hidden = true;
    $("account-view").hidden = false;
    $("account-settings").setAttribute("aria-pressed", "true");
    $("delete-account").hidden = Boolean(state.user?.is_site_admin);
    try {
      const { user } = await api("GET", "/api/users/me");
      if (request === profileRequest && token === state.token) displayProfile(user);
    } catch (error) {
      if (request === profileRequest) $("account-error").textContent = error.message;
    }
  });

  $("profile-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if ($("profile-save").disabled) return;
    const form = new FormData(event.target);
    const token = state.token;
    $("profile-fields").disabled = true;
    updateSaveButton();
    $("account-error").textContent = "";
    try {
      const { user } = await api("PATCH", "/api/users/me", {
        username: form.get("username"),
        email: form.get("email"),
      });
      if (token !== state.token) return;
      displayProfile(user);
      toast("Profile updated");
    } catch (error) {
      $("account-error").textContent = error.message;
    } finally {
      if (token === state.token) {
        $("profile-fields").disabled = false;
        updateSaveButton();
      }
    }
  });

  $("logout").addEventListener("click", () => logout());

  $("password-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = new FormData(event.target);
    const confirmation = event.target.elements.confirmPassword;
    confirmation.setCustomValidity(form.get("newPassword") === form.get("confirmPassword")
      ? "" : "Passwords do not match");
    if (!event.target.reportValidity()) return;
    $("password-error").textContent = "";
    try {
      await api("PATCH", "/api/users/me/password", {
        currentPassword: form.get("currentPassword"),
        newPassword: form.get("newPassword"),
      });
      event.target.reset();
      $("password-dialog").close();
      toast("Password updated");
    } catch (error) {
      $("password-error").textContent = error.message;
    }
  });

  $("password-form").addEventListener("input", () => {
    $("password-form").elements.confirmPassword.setCustomValidity("");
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
    $("delete-error").textContent = "";
    try {
      const check = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: state.user.email,
          password: new FormData(event.target).get("password"),
        }),
      });
      if (!check.ok) {
        const data = await check.json().catch(() => ({}));
        throw new Error(data.error || `Request failed (${check.status})`);
      }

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
    $("password-dialog").showModal();
    $("password-form").elements.currentPassword.focus();
  });

  $("password-cancel").addEventListener("click", () => $("password-dialog").close());

  $("password-dialog").addEventListener("close", () => {
    $("password-form").reset();
    $("password-form").elements.confirmPassword.setCustomValidity("");
    $("password-error").textContent = "";
  });

  return resetUserView;
}
