# Team Information

Wentao Yang, 1008837902, alexwentao.yang@mail.utoronto.ca

Orin Chowdhury, 1012833196, orin.chowdhury@mail.utoronto.ca

Cameron Harding, 993398630, cameron.harding@mail.utoronto.ca

Ishmam Ahmed, 1013787396, ishmam.ahmed@mail.utoronto.ca

# Motivation

Small student teams often rely on group chats and shared documents to coordinate their work. However, relying on these tools alone makes it difficult to maintain a centralized view of task assignments, responsibilities, and project progress. Team members may need to frequently communicate with each other to check assignments and obtain progress updates.

We chose to build a collaborative task management platform that allows team members to organize projects, assign tasks, track progress, and share real-time updates in one place. Our goal is to support a basic workflow that is easy to understand and useful for coordinating group work, reducing unnecessary communication and making responsibilities clearer.

# Objectives

The overall objective of this project is to develop a cloud-native collaborative task management platform that enables teams to organize projects, manage tasks, and track progress efficiently. The platform will focus on the following five objectives:

- **Enable Team-Based Project and Task Management:** Allow users to create teams, organize projects, assign and update tasks, track task progress, and search for tasks by keywords or assignees.

- **Ensure Secure Authentication and Authorization:** Implement JWT-based authentication, password hashing, and role-based access control to protect team resources. Restrict access to backend APIs and the database. Manage sensitive credentials using Docker Secrets.  

- **Facilitate Real-Time Collaboration:** Enable real-time task updates through WebSockets and PostgreSQL LISTEN/NOTIFY, allowing team members connected to different backend replicas to receive updates without manually refreshing the page.  

- **Monitor System Status:** Use DigitalOcean Monitoring and Grafana Cloud to monitor Droplet resource usage and detect potential infrastructure issues through dashboards and alerts.  

- **Ensure Data Persistence and Deployment Reliability:** Preserve application data through PostgreSQL and DigitalOcean Volumes, use Docker Swarm for backend replication and automatic container recovery, and implement database backups to DigitalOcean Spaces to support data recovery.

# Technical Stack

The Collaborative Task Management Platform is built using DigitalOcean, Docker, Docker Swarm, Node.js, Express.js, and PostgreSQL. The architecture supports containerized deployment, persistent storage, secure communication, real-time collaboration, automated backups, and infrastructure monitoring.

## Technologies Used

| Component | Technology | Purpose |
| :---- | :---- | :---- |
| Cloud Infrastructure | DigitalOcean, Ubuntu 24.04 LTS | Hosts two cloud servers |
| Backend | Node.js 22, Express.js | REST APIs and application logic |
| Frontend | HTML, CSS, JavaScript | Provides the web interface for authentication, team management, projects, and tasks |
| Database | PostgreSQL 16 | Stores application data and permissions |
| Persistent Storage | DigitalOcean Block Storage (10 GB) | Preserves database data across container restarts |
| Containerization | Docker, Dockerfiles | Packages applications and dependencies |
| Service Configuration | Compose-format YAML | Defines services, networks, secrets, and deployment settings |
| Orchestration | Docker Swarm | Manages services across two Droplets |
| Networking | Docker Overlay Network, NGINX | Internal communication and HTTPS reverse proxy |
| Security | JWT, Let's Encrypt TLS, Docker Secrets | Authentication, encrypted external access, and credential management |
| Real-Time Updates | WebSockets, PostgreSQL LISTEN/NOTIFY | Synchronizes task notifications across API replicas |
| Monitoring | DigitalOcean Monitoring, Grafana Cloud, Grafana Alloy | Infrastructure metrics, dashboards, and alerts |
| Backup | PostgreSQL pg\_dump, DigitalOcean Spaces | Automated database backups |

## Containerization and Cloud Deployment

The application runs on two DigitalOcean Droplets configured as a Docker Swarm cluster, with one Manager and one Worker.

Dockerfiles build the Node.js API and database backup images; PostgreSQL, NGINX and Grafana Alloy use published images. Compose-format YAML files define their configurations, while Docker Swarm manages deployment, service placement, and restarts.

Five Swarm services are deployed: Node.js API, PostgreSQL, NGINX, database backup, and Grafana Alloy. The API runs with two replicas, one on each Droplet, using a maximum-one-replica-per-node placement constraint.

The `taskapp-db_backend` overlay network allows containers across both Droplets to communicate internally. PostgreSQL is not exposed directly to the public internet.

## Database, Storage, and Security

PostgreSQL 16 stores users, teams, projects, tasks, and permissions. Its data is stored on a dedicated 10 GB DigitalOcean Block Storage volume attached to the Manager, separate from the container filesystem.

Automated PostgreSQL backups run daily at 03:00 UTC and upload database dumps to DigitalOcean Spaces. A 14-day retention policy is configured. Backup logs confirmed successful uploads from November 12 through November 22, 2026\.

NGINX handles incoming HTTPS requests and forwards them to the Express.js API. Let's Encrypt provides TLS certificates, with automatic renewal configured and tested.

JWTs (HS256, one-hour expiry) support user authentication, passwords are hashed with bcrypt (cost 12), and Docker Swarm Secrets protect database credentials, the JWT signing key, the Spaces access keys, and the Grafana Cloud token. A DigitalOcean Cloud Firewall exposes only ports 22, 80, and 443 publicly.

PostgreSQL currently operates as a single instance. Backups support recovery but do not provide automatic database failover or high availability. `backup/restore.sh` restores the latest or a named backup; a restore into a scratch database was tested on November 11, 2026. The Manager node and the NGINX replica running on it are also single points of failure.

## Infrastructure Monitoring and Alerts

DigitalOcean Monitoring is enabled on both Droplets to track CPU utilization, memory usage, disk usage, disk I/O, and network bandwidth.

We also configured the following alert rules for all Droplets:

| Metric | Critical Threshold | Duration |
| :---- | :---- | :---- |
| CPU Utilization | Above 80% | 5 minutes |
| Memory Utilization | Above 85% | 5 minutes |
| Disk Utilization | Above 85% | 5 minutes |

These alerts help identify sustained resource pressure and potential infrastructure problems.

Additionally, `prometheus-node-exporter` runs on both Droplets, and Grafana Alloy scrapes it over the private network and sends the metrics to Grafana Cloud for centralized dashboards. Grafana alert rules for CPU, memory, disk, and node availability, defined in [`monitoring/alert-rules.yml`](monitoring/alert-rules.yml), have been applied in Grafana Cloud. Setup details are in [`docs/monitoring.md`](docs/monitoring.md).

**Grafana Cloud Dashboard:** [View Live Monitoring Dashboard](https://steadydingo1381.grafana.net/public-dashboards/77ddb4d469c74bca95749a778874364f)

## Deployment Verification

The deployment was tested to confirm service health, connectivity, and application functionality.

* All five Docker Swarm services reached their desired replica counts.  
* Both Node.js API replicas were running, one on each Droplet.  
* Both public HTTPS endpoints returned `HTTP 200 OK`.  
* PostgreSQL connectivity and JWT authentication were verified.  
* Cross-replica WebSocket testing confirmed that both API replicas received the same task notification.  
* Project creation, retrieval, and deletion were tested successfully.  
* DigitalOcean dashboards displayed live infrastructure metrics, and backup logs confirmed successful scheduled uploads.

These results demonstrate that the containerized application and supporting cloud infrastructure were operational during testing.

# Features

The Collaborative Task Management Platform is a cloud-hosted web application that allows users to organize teams, manage projects, assign tasks, and collaborate in real time.

## Authentication and Account Management

Users can register, log in, and manage their accounts. JSON Web Tokens (JWT) authenticate protected requests, while passwords are securely hashed using bcrypt. The backend also verifies that user accounts still exist before granting access.

Users can update their profiles, change passwords, and delete accounts subject to permission restrictions.

## Team and Project Management

Users can create teams and organize projects within them. Each team supports administrator and member roles.

Administrators can add members, change roles, and remove members. The application prevents the last administrator from being removed or demoted. PostgreSQL transactions and row locking help maintain consistency when multiple requests occur simultaneously.

Team administrators can also rename or delete a team, and create, edit, or delete its projects. Members can view the team's data and create and update tasks; only administrators can delete tasks.

## Task Management

Users can create, update, delete, and assign tasks within projects according to their permissions. Tasks support titles, descriptions, statuses, priorities, due dates, and assignees.

The application provides keyword searching (whole-word, full-text matching) and assignee filtering to help users find relevant tasks.

## Real-Time Collaboration

WebSockets notify connected users when tasks change. PostgreSQL LISTEN/NOTIFY distributes these notifications across backend replicas.

Live updates cover the tasks of the currently open project. The frontend refreshes task information when updates arrive and retrieves current data after reconnecting.

# User Guide

The application is accessible through the deployed website:

[**https\://159.89.114.78/**](https://159.89.114.78/)

## 1\. Registration and Login

Open the application in a web browser. New users can select **Sign up** and register with a username, email address, and password.

Existing users can log in with their registered credentials.

After login, the main dashboard displays the available teams and projects.

## 2\. Creating a Team

Locate **My teams** in the left sidebar and click the **\+** button. Enter a team name and select **Create team**.

The newly created team appears in the sidebar, and its creator becomes an administrator.

Administrators can rename the team from **Team information** or delete it from the team menu.

## 3\. Managing Team Members

Right-click a team and open **Team information** to view its members.

Administrators can add existing users by email, promote or demote members, and remove members.

Regular members cannot perform restricted administrative operations. The system also prevents the removal of a team's final administrator.

## 4\. Creating Projects

Right-click a team and choose **New project** from its menu.

Enter the project name and optional details, then create the project. Projects appear under their associated teams.

Right-click a project to open **Project information**, where administrators can edit its name and description, or to delete it.

## 5\. Managing Tasks

Open a project and select **Add a task**.

Enter the task title and configure its description, status, priority, assignee, and due date as needed.

Existing tasks can be selected and edited. Only team administrators can delete tasks.

![Task Management Platform](<images/task-management-platform.png>)

**Figure** 1:  Task Management Platform dashboard showing project tasks, status tracking, priority levels, and search and filtering options.

## 6\. Searching and Filtering

Use the keyword search field to find tasks by whole words in the title or description.

The assignee filter allows users to display tasks assigned to a particular member.

## 7\. Real-Time Updates

When tasks are created, updated, or deleted, connected clients receive WebSocket notifications.

The interface refreshes the relevant task information without requiring users to manually reload the page.

## 8\. Account Settings

Users can open **Account settings** to update personal information, change passwords, log out, or delete their account.

Changing a password requires the current password. The web interface also asks for the password before deleting an account, although the API itself does not enforce this check. Users who administer a team cannot delete their account.

# Development Guide

## Prerequisites

Local development requires Git, Node.js 20 or newer, npm, Docker, and Docker Compose.

## 1\. Clone the Repository

```bash
git clone https://github.com/cjharrington85/ECE1779_Final_Project.git
cd ECE1779_Final_Project
```

## 2\. Start PostgreSQL

Create the development database password file:

```bash
mkdir -p secrets
echo 'devpassword' > secrets/db_password.txt
```

Start PostgreSQL using Docker Compose:

```bash
docker compose up -d db
```

PostgreSQL runs locally on port 5432\. When initialized with an empty volume, it executes the database schema in db/init/001\_schema.sql.

Optional development data can be loaded using:

```bash
docker compose --profile seed run --rm seed
```

## 3\. Configure the Backend

Install the backend dependencies:

```bash
cd server
npm ci
```

Copy the example environment file to create the local configuration:

```bash
cp .env.example .env
```

Configure the database connection and JWT secret in the `.env` file:

```
PORT=3000
DB_HOST=localhost
DB_PORT=5432
DB_USER=taskapp
DB_PASSWORD=devpassword
DB_NAME=taskapp
JWT_SECRET=<secure-random-secret>
```

Replace the JWT placeholder with a securely generated secret. Development credentials must not be used in production or committed to the repository.

## 4\. Run the Application

Start the Express server:

```bash
node src/index.js
```

Access the local application at:

`http://localhost:3000/`

The health-check endpoint is:

`http://localhost:3000/health`

The frontend is served directly by Express from `server/public/`, without requiring a separate frontend build.

## 5\. Run Tests

The repository includes automated tests for users, teams, projects, tasks, authentication-related operations, and WebSockets.

After configuring the PostgreSQL test environment according to [`server/test/README.md`](server/test/README.md), run the complete test suite from the `server` directory:

```bash
npm test
```

This command runs the automated test suite defined in `server/package.json`.

Local development uses Docker Compose, while production deployment uses Docker Swarm.

## 6\. Production Deployment

Prerequisites on the cluster: the Block Storage volume mounted on the Manager, TLS certificates under `/etc/letsencrypt/live/ece1779-taskapp`, the repository at `/root/taskapp-build` on the Manager (NGINX reads its configuration from there), and the files `db_password.txt`, `spaces_key.txt`, `spaces_secret.txt`, and `grafana_cloud_token.txt` in `secrets/`.

Build the API image on **both** nodes and the backup image on the Manager:

```bash
docker build -t taskapp-api:final ./server        # both nodes
docker build -t taskapp-backup:latest ./backup    # Manager only
```

Deploy from the repository root on the Manager. The stack names `taskapp-db` and `taskapp-app` are required because other files refer to them.

```bash
docker stack deploy -c docker-stack.yml taskapp-db
openssl rand -base64 48 | docker secret create taskapp-app_jwt_secret -   # first deployment only
docker stack deploy -c docker-stack-app.yml taskapp-app
docker stack deploy -c docker-stack-proxy.yml taskapp-proxy
docker stack deploy -c docker-stack-monitoring.yml monitoring
```

See [`docs/infrastructure.md`](docs/infrastructure.md) and [`docs/monitoring.md`](docs/monitoring.md) for server, firewall, and monitoring setup.

# Deployment Information

The application is deployed on DigitalOcean using a two-node Docker Swarm cluster consisting of Manager and Worker Droplets.

The deployment uses two Node.js API replicas, PostgreSQL for shared data, and Nginx for HTTPS access. Additional infrastructure details are documented in the Technical Stack section.

**Live Application:** [https\://159.89.114.78/](https://159.89.114.78/)

**Backend Health Checks:**

* Manager: [https\://159.89.114.78/health](https://159.89.114.78/health)  
* Worker: [https\://138.197.156.189/health](https://138.197.156.189/health)

Both health endpoints returned `{"status":"ok"}` during browser verification on December 2, 2026\. Both addresses reach the NGINX service on the Manager through the Swarm routing mesh, which forwards requests to the API service, so they do not test each node's API replica individually.

The deployed Manager homepage was also confirmed to display the Task Management Platform interface, including team navigation, project selection, and account controls.

The application is accessible through the public HTTPS endpoint for demonstration and evaluation.

# AI Assistance & Verification (Summary)

## Where AI Contributed

AI tools, including Claude, ChatGPT and Codex, meaningfully contributed to the following aspects of our project:

- Project planning: Refining our initial project objectives and identifying data persistence and deployment reliability as an additional objective.

- Code review: Reviewing the Web UI implementation against existing backend APIs, identifying missing frontend integrations, and analyzing inconsistencies with our role-based access control (RBAC) model.

- Web UI refactoring: developing interactive prototypes, generating implementation prompts, and assisting with incremental improvements to the interface layout, interaction design, and code organization.

## Representative Limitation

The initial Claude-assisted Web UI implementation did not fully align with our existing backend functionality or authorization model. Manual testing revealed missing frontend integrations, incorrect permission handling, and incomplete functionality. Subsequent Codex-assisted refactoring also introduced unintended layout changes and deviated from our intended UI design.

Rather than accepting AI output without review, our team requested corrections, narrowed the scope of subsequent prompts, and removed the newly introduced site administrator feature because it was outside the original project scope and introduced unnecessary complexity.

## Verification

Our team evaluated and verified AI-generated suggestions through:

- Evaluating the suggested project objectives against the course requirements and our intended application architecture.

- Testing the Web UI, examining frontend API integrations, and comparing its permission handling against the existing backend RBAC model.

- Comparing the refactored interface against the intended interactive prototype, identifying unintended changes, and refining the implementation through more targeted instructions.

Representative AI interactions are documented in [ai-session.md](ai-session.md).

# Individual Contributions

The summary below follows the Git commit and pull request history.

| Team member | Main contributions | Pull requests |
| :---- | :---- | :---- |
| **Wentao Yang** | Task and project APIs, input validation, task filtering and search, WebSocket updates with PostgreSQL LISTEN/NOTIFY (including ordering, reconnect handling and heartbeat), most of the route and WebSocket tests, fixes and tests for the user and team APIs, redesign of the web UI into separate modules, removal of the site administrator features, a session-handling fix, UI review, final README, AI session record and video demo | \#23, \#25, \#28, \#30, \#31, \#32, \#37, \#39 (review and follow-up commits), \#42, \#44 |
| **Orin Chowdhury** | User registration and authentication, team management APIs, user and team CRUD operations, team role management, protections for administrator and deleted accounts, centralized request authentication, and review of task API pull requests | \#23 (review), \#25, \#28, \#31 (review) |
| **Cameron Harding** | Database schema and development seed data, Docker Compose setup, PostgreSQL Swarm stack with persistent storage, backup and restore service, Grafana Alloy monitoring, alert rules and public dashboard, database and deployment documentation, README corrections, WebSocket code review, persistence demonstration scripts, and the initial web UI with review fixes | \#14–\#18, \#32 (review), \#33, \#34, \#39, \#46, \#48 |
| **Ishmam Ahmed** | DigitalOcean infrastructure, firewall and monitoring documentation, backend Dockerfile, API Swarm stack, NGINX reverse proxy with TLS, the fix for PostgreSQL notification connectivity across the Swarm, and README updates for the frontend stack and Grafana dashboard link | \#22, \#24, \#26, \#27, \#35, \#36, \#38, \#45, \#47 |

# Lessons Learned and Concluding Remarks

## Lessons Learned

- **Distributed behaviour needs testing in the deployed environment.** Real-time notifications depend on a long-lived database connection. In Swarm, we had to connect through task-level DNS (`tasks.taskapp-db_db`) instead of the service virtual IP, then confirm that both API replicas received the same event.  

- **Asynchronous code can fail intermittently.** A single passing test run was not enough. Repeated runs showed that WebSocket events could arrive out of order, and review also identified that a dropped database listener could go unnoticed.  

- **Recovery has to be validated.** The database's data survived a reboot, but the service did not restart until we corrected its restart policy. Similarly, we treated a backup as useful only after restoring it.  

- **Passing tests do not guarantee a usable product.** Trying the interface as a user revealed missing features that backend tests could not.  

- **Scope should be agreed before features are built.** The site administrator role added code, deployment steps and review effort before the team decided to remove it.

## Concluding Remarks

The project gave us practical experience connecting application development with cloud operations: containerization, orchestration, persistent storage, secrets, TLS, monitoring and backups. Working through pull requests and reviews helped us combine these parts and catch problems that individual testing missed.

The main limitation is that PostgreSQL runs as a single instance on the Manager node, which is also the only Swarm manager and hosts the only NGINX replica. Backups allow recovery but do not provide automatic failover. Next steps could be high availability for these components, a container registry for consistent image distribution, a domain name for the public endpoint, and automated CI/CD browser tests for the interface.

# Video Demo

[Watch the Project Demo](https://drive.google.com/file/d/1PamZbNbJ5hXuI59Px9OKn5HQoLZZm1St/view?usp=drive_link)
