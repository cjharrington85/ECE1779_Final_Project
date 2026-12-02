const $ = (id) => document.getElementById(id);

export function showAuthForm(register = false) {
  $("login-form").hidden = register;
  $("register-form").hidden = !register;
  $("auth-error").textContent = "";
  $("auth-success").textContent = "";
}

export function initAuth({ api, state, start, onLogout }) {
  $("show-register").addEventListener("click", (event) => {
    event.preventDefault();
    showAuthForm(true);
  });

  $("show-login").addEventListener("click", (event) => {
    event.preventDefault();
    showAuthForm();
  });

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

  return function logout(message = "") {
    state.token = null;
    state.user = null;
    sessionStorage.clear();
    showAuthForm();
    $("auth-error").textContent = message;
    onLogout();
  };
}
