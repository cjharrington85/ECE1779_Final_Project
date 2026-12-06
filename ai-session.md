## Defining the Project Objectives (Translated from Chinese)

### Prompt

I have identified four main objectives for our project:

1. Provide the core application functionality, including users, roles, project management, task creation, task assignment, status tracking and search.

2. Implement authentication and authorisation, which also correspond to an advanced feature.

3. Improve collaboration by allowing other users to see task updates in real time.

4. Provide a monitoring dashboard that allows operators to observe resource consumption in real time and make informed decisions about the number and distribution of API and database instances, thereby supporting orchestration.

### AI Response

The four objectives can be expressed at a higher level rather than simply repeating the project's key features.

| No. | Proposed objective | Focus |
| --- | --- | --- |
| 1 | **Enable Team-Based Project and Task Management** | Core application functionality |
| 2 | **Ensure Secure Authentication and Authorisation** | Identity and access control |
| 3 | **Facilitate Real-Time Collaboration** | Timely sharing of task updates |
| 4 | **Improve System Observability and Resource Management** | Monitoring and operational decisions |

**Objective 1 — Enable Team-Based Project and Task Management**

Organise the core functionality around the relationship `Users → Teams → Projects → Tasks`. Cover team and project organisation, task creation, assignment, modification, status tracking, and searching by keyword, assignee or status. Discuss role-specific permissions under Objective 2 to avoid repetition.

**Objective 2 — Ensure Secure Authentication and Authorisation**

Distinguish authentication (verifying a user's identity) from authorisation (determining which operations the user may perform). The system should prevent unauthenticated access, restrict access to private team data, and enforce role-specific permissions. Emphasise the depth of the RBAC and security design rather than merely the use of JWTs. Whether the implementation qualifies as an advanced security feature depends on its actual capabilities.

**Objective 3 — Facilitate Real-Time Collaboration**

When one user changes a task, other users viewing the same project should see the update without refreshing the page. For example, if Alice changes a task from `To Do` to `In Progress`, Bob's interface should update automatically. WebSocket is the implementation mechanism rather than the objective itself. The architecture should also explain how updates propagate between backend replicas in Docker Swarm.

**Objective 4 — Improve System Observability and Resource Management**

Monitoring can provide information for orchestration decisions.

![Monitoring and Orchestration](<images/monitoring-and-orchestration.png>)

High backend CPU utilisation may justify adding backend replicas. PostgreSQL, however, cannot be scaled simply by adding instances in the same way as a stateless API. Monitoring also does not imply automatic scaling: operators could observe the dashboard and manually adjust Swarm replica counts.

**Additional objective — Ensure Data Persistence and Deployment Reliability**

The four proposed objectives do not explicitly cover a central course requirement: building a stateful cloud-native application. A fifth objective could cover PostgreSQL persistence, DigitalOcean Volumes, Swarm-managed backend replicas, container failure recovery, and automated database backup and recovery.

| Objective 4 | Objective 5 |
| --- | --- |
| System observability | Data persistence and service reliability |
| Monitoring | Persistence and reliability |
| Resource utilisation analysis | Container recreation and failure recovery |
| Support for orchestration decisions | Deployment and recovery mechanisms |

The resulting five objectives cover application functionality, security, real-time collaboration, observability, and persistence and reliability. Each objective can be described in two or three sentences, leaving implementation details for the architecture section.

### What Your Team Did With It

- The AI helped us organize our initial ideas into clearly defined project objectives and identified data persistence and deployment reliability as an additional objective.

- Our group evaluated the suggested objectives against the project requirements and our intended application architecture, and ultimately adopted them.

## Reviewing and Testing the Existing GUI (Translated from Chinese)

### Prompt

These are some of the issues I have identified so far. Could you help me review them?

I've tried the GUI you provided. Most of the features were implemented, but there were still many problems.

1. Can't delete user himself -> `DELETE users/me` isn't implemented

2. Can't see the teams belonging to himself -> `GET teams/` isn't implemented

3. Can't add a user to a team -> `POST teams/:teamId/members` isn't implemented

4. Normal user can't see the team members -> `GET teams/:teamId/members` has problem

5. Can't see descriptions of a project

6. Can't delete a task -> `DELETE tasks/:taskId` isn't implemented

7. New feature - Site admin ?????

### AI Response

I have reviewed the frontend code and backend routes in PR #39 again. Most of the issues you identified do indeed exist, and some of them are not simply missing features but inconsistencies between the GUI and the existing RBAC design.

I suggest clearly distinguishing between **Missing GUI Integration** and **Backend Bug** in your review. Otherwise, the PR author might misunderstand your comments as suggesting that the backend APIs themselves have not been implemented.

**1. Reviewing Each of Your Findings**

| # | Issue You Identified | Code Review Findings |
| :---: | :--- | :--- |
| 1 | Users cannot delete their own accounts | Confirmed: the backend API already exists, but it has not been integrated into the GUI. |
| 2 | Users cannot view the teams they belong to | Requires further verification: the GUI already calls `GET /api/teams`, but there may be an issue with how the results are displayed. |
| 3 | Users cannot add other users to a team | Confirmed: the GUI only allows site administrators to add members, not regular team administrators. |
| 4 | Regular team members cannot view team members | Confirmed: there is an issue with the GUI's permission design. |
| 5 | Project descriptions cannot be viewed | Confirmed: the GUI does not render project descriptions. |
| 6 | Tasks cannot be deleted | Confirmed: the backend API already exists, but it has not been integrated into the GUI. |
| 7 | Introduction of the Site Admin role | Design concern: the motivation behind introducing this role needs to be explained. |

Among these, I think issues 3, 4 and 7 deserve particular attention.

**Issue 3: Team Administrators Cannot Add Members**

The frontend explicitly contains the following code:

```javascript
form.hidden = !isSiteAdmin();
```

However, your original backend design allows team administrators to add members.

This is not simply a missing feature. Rather, the GUI does not correctly reflect the existing permission model.

**Issue 4: Regular Members Cannot View Team Members**

The frontend contains the following code:

```javascript
const canManageMembers = () => isAdmin() || isSiteAdmin();
```

```javascript
$("tab-members").hidden = !canManageMembers();
```

This implementation actually confuses two distinct permissions:

- View Members: permission to view team members.
- Manage Members: permission to manage team members.

Although regular team members do not have permission to manage other members, they are allowed to view the member list. The GUI should not hide the entire Members tab simply because a user lacks member management permissions.

**Issue 7: Site Admin**

I suggest asking about the motivation behind this design rather than immediately requesting its removal. This feature affects not only the GUI but also the authorisation model and deployment configuration. It should therefore be discussed within the team.

**2. Suggested Pull Request Review**

I have preserved your original meaning whilst refining the English wording. I have also included the keyword filtering issue you mentioned previously.

---

I've tested the Web UI you provided. The overall UI design looks good, and many of the core features are working. However, I noticed several issues and missing integrations with our existing backend APIs:

1. Users cannot delete their own accounts. The existing `DELETE /api/users/me` endpoint is not integrated into the UI.

2. I was unable to properly view the teams I belong to. Although the UI calls `GET /api/teams`, this functionality does not appear to work as expected.

3. Team admins cannot add users to their teams through the UI, even though our existing `POST /api/teams/:teamId/members` endpoint supports this operation. Currently, this UI functionality is restricted to site admins.

4. Regular team members cannot view the member list. Viewing and managing team members should be treated as separate permissions, consistent with our existing RBAC design.

5. Project descriptions are not displayed.

6. Tasks cannot be deleted through the UI, although `DELETE /api/tasks/:taskId` is already implemented in the backend.

7. Keyword filtering does not work as expected.

**Site Admin**

Could you explain the motivation behind introducing the site admin role? Our existing RBAC model is team-based, and I am not sure why a global administrator is necessary for the Web UI.

Since this feature introduces changes to our authorisation model and deployment configuration, I think it would be better to discuss it separately before merging.

Given that the GUI is optional according to the project requirements, I would prefer to prioritise the correctness and stability of our existing functionality rather than introduce additional features at this stage.

---

**3. You Have Actually Already Done a Considerable Amount of Review Work**

The issues you identified cover:

- API integration
- Functional completeness
- RBAC consistency
- Scope creep
- Deployment complexity

This is already a substantive code review.

I have not actually run the GUI, so the specific causes of issue 2 and the keyword filtering issue still require further verification. Most of the remaining issues can be confirmed through code inspection.

You can now submit this review and let the PR author explain and address these issues, rather than continuing to review more than a thousand lines of code yourself.

A code review does not require the reviewer to identify every single issue, nor does it require the reviewer to resolve every issue personally.

### What Your Team Did With It

- We manually tested the proposed Web UI as well as identified several missing features and inconsistencies with our existing backend APIs and role-based access control (RBAC) model before consulting the AI.

- The AI helped distinguish missing frontend integrations from backend defects. However, its initial assessment of keyword filtering was inaccurate, as the functionality was entirely absent from the UI rather than incorrectly implemented.

- Based on the manual testing results and AI-assisted code review, we requested that the PR author implement the missing frontend functionality and correct the inconsistencies with our existing RBAC model. We then refactored the Web UI to improve its layout and usability. Finally, we removed the newly introduced site administrator feature, as it was outside the original project scope and introduced unnecessary complexity.

## Refactoring and Correcting the Team and Project UI (Translated from Chinese)

### Prompt

Look, the current implementation seems to have all the functionality, but its UI design is significantly different from the interactive prototype you provided. I do not really want Codex to redesign everything. I simply want something similar to the interactive prototype whilst preserving the original colour scheme.

Didn't we have a very productive discussion about the User Settings page earlier? That UI design was exactly what I wanted, and I have included it in the third screenshot.

What I find particularly difficult to understand is that I never asked you to move the live indicator to the bottom-left corner.

![Current implementation](<images/current-implementation.png>)

![Interactive prototype](<images/interactive-prototype.png>)

![Account Settings reference](<images/account-settings-reference.png>)

### AI Response

You are right. This time, the implementation has indeed deviated from what we intended, and the problems are quite specific:

1. It has implemented all the functionality, but

2. Its layout and interaction design do not follow the design language we previously established.

I particularly agree with the following points:

- Preserve the original dark colour scheme rather than redesigning the theme.

- Follow the layout of the interactive prototype I provided as closely as possible, rather than freely introducing new design ideas.

- The User Settings page was a successful design, and subsequent pages should follow the same design language.

- The live indicator should not have been moved to the bottom-left corner without your approval. This was not something you requested.

- What you want is incremental refinement, not for Codex to redesign an entire application for you.

Therefore, we should not give Codex another broad, all-encompassing request at this stage.

What we need now is a narrowly scoped visual refinement prompt: preserve the existing functionality and only modify the layout and styling of the Team Information page and sidebar so that they more closely resemble your interactive prototype.

**First, clarify the objectives**

In this step, we are **NOT**:

- Redesigning the team management logic.

- Changing the APIs.

- Changing permissions.

- Modifying site admin functionality.

- Changing the location of the live indicator.

- Modifying the User Settings page that you are already satisfied with.

We are **ONLY**:

- Refining the visual structure of the Team Information / Team Details page to more closely resemble the prototype.

- Making the sidebar more consistent with the prototype.

- Making the placement of buttons and action controls more restrained and consistent.

- Preserving the existing colour theme.

**The New Prompt You Should Give to Codex**

You can send the following prompt directly to Codex:

```markdown
Refine the current Team Details / Team Information UI so that it matches the previously established design language of the Account Settings page and the provided interactive prototype.

This is a visual and layout refinement only. Do not redesign the application or reimplement functionality.

## Primary design goal

Preserve the current dark colour theme, but make the Team Information view visually resemble the provided interactive prototype:

- simple
- clean
- minimal
- vertically structured
- information-first
- actions shown compactly and intentionally

The Account Settings page that was previously refactored is the visual reference for spacing, typography, and general layout quality. Reuse that same design language.

## Important constraints

- Do NOT redesign the whole app.
- Do NOT change backend logic, API usage, RBAC, or site admin behaviour.
- Do NOT move the live/offline indicator from its current location unless explicitly required.
- Do NOT refactor unrelated features.
- Do NOT change the current colour palette/theme.
- Do NOT make broad structural rewrites.
- Do NOT add new dependencies or frameworks.
- Make the smallest possible UI changes.

## Sidebar refinement

Refine the sidebar to be closer to the interactive prototype:

- Keep "Task Manager" at the top.
- Keep "My teams" as the sidebar section heading.
- Keep the existing dark theme.
- Keep the existing team/project hierarchy and functionality.
- Do NOT display large floating action buttons in a way that visually dominates the sidebar.
- The "new team" action should be compact and subtle, aligned with the "My teams" heading.
- Team menu buttons should be compact and visually secondary.
- Preserve the current functionality for team expansion/collapse and project selection.

## Team Information / Team Details view refinement

Refine the current Team Information page so it visually resembles the interactive prototype:

- Use a simple breadcrumb-like label above the main title, e.g. "Teams / Information".
- Display the team name as the main heading.
- Display "Your role: ..." directly below the title.
- Separate content into clear vertical sections with subtle dividers:
  1. Team information
  2. Projects
  3. Team members

### Team information section

- Show the team name in a simple information layout.
- Keep the Edit action compact and visually secondary.
- Do not place oversized or isolated menu buttons far away from the content.

### Projects section

- Show projects as a clean vertical list.
- Each project row should feel like a navigable item.
- Keep the "New project" action compact and aligned with the section header, not floating far to the right as a large standalone button.
- If possible, visually echo the prototype's simple project-row style.

### Team members section

- Show members in a compact, readable list.
- Avoid making the UI feel like a bulky admin dashboard.
- Keep the "Add member" action compact and aligned with the section header.
- Keep management actions available, but visually secondary.

## Tabs / top controls

If the current view contains top tabs such as "Tasks", "Team details", and "Team data (admin)":

- keep the functionality,
- but visually simplify them so they do not dominate the page,
- and ensure the Team Details content remains the main visual focus.

## Consistency requirement

The Team Details page should feel like it belongs to the same UI system as the already-refined Account Settings page:

- similar spacing
- similar typography hierarchy
- similar container width
- similar button treatment
- similar restraint in layout

## Scope

Only refine:

- sidebar layout styling
- team details / team information page styling
- placement and presentation of existing actions

Do not modify:

- account settings page
- login / signup page
- task view functionality
- site admin logic
- WebSocket logic
- backend code

After implementation, summarise exactly which files were changed and what visual/layout refinements were made.

Do not commit the changes.
```

**The Difference Between This Prompt and the Previous One**

This time, I have deliberately restricted the scope very tightly. The key distinction is as follows:

**What Codex is allowed to change:**

- The styling of the sidebar and the placement of its buttons.

- The layout and visual hierarchy of the Team Details page.

**What Codex is not allowed to change:**

- The location of the live indicator.

- The colour theme.

- Functional logic.

- The Account Settings page.

- Site admin functionality.

- The backend.

In other words, this step is not about implementing new features. It is about making the existing pages look more like what you intended.

**I Suggest Adding One More Explicit Constraint**

Because Codex can easily go beyond the intended scope, you could add the following instruction:

```text
Do not introduce any large new layout ideas. This is a refinement task, not a redesign task.
```

Another useful instruction would be:

```text
When in doubt, prefer preserving the current functionality and only reducing visual clutter.
```

**What You Should Do Now Is Not Simply Continue with the Next Feature**

Instead, we should first correct the current implementation:

- Preserve the current state in which the functionality is already available.
- Bring the visual design back in line with the prototype.
- Prevent Codex from modifying other modules again.

Once this page has been properly refined, we can move on to the next step.

Otherwise, continuing with the implementation will only make it increasingly resemble a different application that happens to work, rather than the GUI you actually wanted.

If you would like, I can also condense this prompt into a shorter version that more closely resembles the prompts you normally send to Codex.

### What Your Team Did With It

- The AI-generated prompts helped us incrementally refactor the existing Web UI without introducing additional frontend frameworks or increasing deployment complexity.

- During manual inspection, our group found that the AI-assisted implementation, despite providing the required functionality, deviated significantly from our intended interactive prototype. It also introduced unnecessary changes, including relocating the WebSocket connection status indicator without our approval.

- Rather than accepting the implementation as it was, we used shorter, more targeted instructions to refine the UI, focusing on the intended layout whilst preserving the existing colour theme and functionality.
