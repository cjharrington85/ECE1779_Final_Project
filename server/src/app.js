const path = require("node:path");
const express = require("express");
const taskRoutes = require("./routes/task-routes");
const projectRoutes = require("./routes/project-routes");
const authRoutes = require("./routes/auth-routes");
const userRoutes = require("./routes/user-routes");
const authenticate = require("./middleware/auth");
const teamRoutes = require("./routes/team-routes");
const adminRoutes = require("./routes/admin-routes");
const siteAdminRoutes = require("./routes/site-admin-routes");

const app = express();

app.use(express.json());

app.get("/health", (_, res) => {
  res.json({ status: "ok" });
});

// Registration and login APIs (public)
app.use("/api/auth", authRoutes);

// User management APIs (authentication required)
app.use("/api/users", authenticate, userRoutes);

// Task and project APIs (authentication required)
app.use("/api/tasks", authenticate, taskRoutes);
app.use("/api/projects", authenticate, projectRoutes);

// Team management APIs (authentication required)
app.use("/api/teams", authenticate, teamRoutes);

// Site-admin APIs (authentication and site admin flag required)
app.use("/api/site-admin", authenticate, siteAdminRoutes);

// Team-admin data viewer (authentication and team admin role required)
app.use("/api/admin", authenticate, adminRoutes);

// Web UI (static files, no build step)
app.use(express.static(path.join(__dirname, "../public")));

module.exports = app;
