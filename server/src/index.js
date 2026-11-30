require("dotenv").config();

const http = require("http");
const app = require("./app");
const attachTaskWebSocket = require("./task-websocket");
const startTaskListener = require("./task-listener");
const { ensureSiteAdminAccounts } = require("./site-admin");

const PORT = process.env.PORT || 3000;
const server = http.createServer(app);
const wss = attachTaskWebSocket(server);

// Do not accept connections until the database notification listener is ready.
ensureSiteAdminAccounts()
  .then(() => startTaskListener(wss))
  .then(() => {
    server.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  })
  .catch((error) => {
    console.error("Failed to start:", error);
    process.exit(1);
  });
