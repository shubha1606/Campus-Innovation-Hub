const test = require("node:test");
const assert = require("node:assert/strict");
const Project = require("../models/Project");
const ProjectApplication = require("../models/ProjectApplication");
const ProjectComment = require("../models/ProjectComment");
const ProjectActivity = require("../models/ProjectActivity");
const Notification = require("../models/Notification");
const ProjectMentorRequest = require("../models/ProjectMentorRequest");
const ProjectUpdate = require("../models/ProjectUpdate");
const {
  createProjectApplication,
  reviewProjectApplication,
} = require("../controllers/projectApplicationController");
const { createProjectComment } = require("../controllers/projectDiscussionController");
const {
  createProjectUpdate,
  updateProjectUpdate,
} = require("../controllers/projectUpdateController");
const { respondToMentorRequest } = require("../controllers/projectMentorRequestController");
const {
  canContributeToProject,
  canManageProject,
  canViewProject,
} = require("../utils/projectAccess");

const response = () => ({
  statusCode: 200,
  body: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  },
});

test("project permissions separate owners, team members, admins, and other users", () => {
  const project = {
    createdBy: "owner-id",
    teamMembers: ["member-id"],
  };

  assert.equal(canManageProject(project, { _id: "owner-id", role: "student" }), true);
  assert.equal(canManageProject(project, { _id: "member-id", role: "student" }), false);
  assert.equal(canContributeToProject(project, { _id: "member-id", role: "student" }), true);
  assert.equal(canContributeToProject(project, { _id: "other-id", role: "student" }), false);
  assert.equal(canManageProject(project, { _id: "admin-id", role: "admin" }), true);
  assert.equal(canViewProject({ ...project, hidden: true }, { _id: "other-id", role: "student" }), false);
  assert.equal(canViewProject({ ...project, hidden: true }, { _id: "admin-id", role: "admin" }), true);
});

test("approving a join request adds the applicant to the project team", async () => {
  const originalFindProject = Project.findById;
  const originalFindOneAndUpdate = Project.findOneAndUpdate;
  const originalFindApplication = ProjectApplication.findOne;
  const originalCreateActivity = ProjectActivity.create;
  const originalCreateNotification = Notification.create;
  const originalInsertNotifications = Notification.insertMany;
  ProjectActivity.create = async (data) => data;
  Notification.create = async (data) => data;
  Notification.insertMany = async (data) => data;
  let applicationSaved = false;
  const project = {
    _id: "project-id",
    createdBy: "owner-id",
    teamMembers: [],
  };
  const application = {
    _id: "application-id",
    project: "project-id",
    applicant: "student-id",
    status: "Pending",
    async save() {
      applicationSaved = true;
    },
  };
  Project.findById = async () => project;
  Project.findOneAndUpdate = async () => {
    project.teamMembers.push("student-id");
    return project;
  };
  ProjectApplication.findOne = async () => application;

  try {
    const res = response();
    await reviewProjectApplication(
      {
        params: { projectId: "project-id", applicationId: "application-id" },
        body: { status: "Approved" },
        user: { _id: "owner-id", role: "student" },
      },
      res
    );

    assert.equal(res.statusCode, 200);
    assert.deepEqual(project.teamMembers, ["student-id"]);
    assert.equal(application.status, "Approved");
    assert.ok(application.reviewedAt instanceof Date);
    assert.equal(applicationSaved, true);
  } finally {
    Project.findById = originalFindProject;
    Project.findOneAndUpdate = originalFindOneAndUpdate;
    ProjectApplication.findOne = originalFindApplication;
    ProjectActivity.create = originalCreateActivity;
    Notification.create = originalCreateNotification;
    Notification.insertMany = originalInsertNotifications;
  }
});

test("students can apply to group projects and project members can create milestones", async () => {
  const originalFindProject = Project.findById;
  const originalFindApplication = ProjectApplication.findOne;
  const originalCreateApplication = ProjectApplication.create;
  const originalCreateUpdate = ProjectUpdate.create;
  const originalCreateActivity = ProjectActivity.create;
  const originalCreateNotification = Notification.create;
  const originalInsertNotifications = Notification.insertMany;
  ProjectActivity.create = async (data) => data;
  Notification.create = async (data) => data;
  Notification.insertMany = async (data) => data;
  const project = {
    _id: "project-id",
    createdBy: "owner-id",
    teamMembers: ["member-id"],
    projectType: "Group",
    applicationsOpen: true,
    maxTeamMembers: 5,
    neededRoles: [],
  };
  Project.findById = async () => project;
  ProjectApplication.findOne = async () => null;
  let applicationData;
  let updateData;
  ProjectApplication.create = async (data) => {
    applicationData = data;
    return { ...data, status: "Pending" };
  };
  ProjectUpdate.create = async (data) => {
    updateData = data;
    return data;
  };

  try {
    const applicationRes = response();
    await createProjectApplication(
      {
        params: { projectId: "project-id" },
        body: { message: "I can help with React" },
        user: { _id: "student-id", role: "student" },
      },
      applicationRes
    );
    assert.equal(applicationRes.statusCode, 201);
    assert.equal(applicationData.project, "project-id");
    assert.equal(applicationData.applicant, "student-id");

    const updateRes = response();
    await createProjectUpdate(
      {
        params: { projectId: "project-id" },
        body: { type: "milestone", title: "Prototype", body: "Build the first demo" },
        user: { _id: "member-id", role: "student" },
      },
      updateRes
    );
    assert.equal(updateRes.statusCode, 201, JSON.stringify(updateRes.body));
    assert.equal(updateData.type, "milestone");
    assert.equal(updateData.status, "planned");
  } finally {
    Project.findById = originalFindProject;
    ProjectApplication.findOne = originalFindApplication;
    ProjectApplication.create = originalCreateApplication;
    ProjectUpdate.create = originalCreateUpdate;
    ProjectActivity.create = originalCreateActivity;
    Notification.create = originalCreateNotification;
    Notification.insertMany = originalInsertNotifications;
  }
});

test("milestone status changes are recorded and assignments cannot target non-members", async () => {
  const originalFindProject = Project.findById;
  const originalFindUpdate = ProjectUpdate.findById;
  const originalCreateActivity = ProjectActivity.create;
  const originalInsertNotifications = Notification.insertMany;
  const project = {
    _id: "project-id",
    createdBy: "owner-id",
    teamMembers: ["member-id"],
    title: "Campus app",
  };
  const update = {
    project: "project-id",
    status: "planned",
    title: "Prototype",
    async save() {},
  };
  let activityData;
  Project.findById = async () => project;
  ProjectUpdate.findById = async () => update;
  ProjectActivity.create = async (data) => {
    activityData = data;
    return data;
  };
  Notification.insertMany = async (data) => data;

  try {
    const statusRes = response();
    await updateProjectUpdate(
      {
        params: { projectId: "project-id", updateId: "update-id" },
        body: { status: "completed" },
        user: { _id: "member-id", role: "student", name: "Team member" },
      },
      statusRes
    );
    assert.equal(statusRes.statusCode, 200);
    assert.equal(activityData.action, "milestone_status_changed");

    const assignmentRes = response();
    await updateProjectUpdate(
      {
        params: { projectId: "project-id", updateId: "update-id" },
        body: { assignee: "outside-id" },
        user: { _id: "member-id", role: "student", name: "Team member" },
      },
      assignmentRes
    );
    assert.equal(assignmentRes.statusCode, 400);
    assert.equal(assignmentRes.body.message, "Milestones can only be assigned to project members");
  } finally {
    Project.findById = originalFindProject;
    ProjectUpdate.findById = originalFindUpdate;
    ProjectActivity.create = originalCreateActivity;
    Notification.insertMany = originalInsertNotifications;
  }
});

test("a mentor can only respond to invitations addressed to that mentor", async () => {
  const originalFindRequest = ProjectMentorRequest.findOne;
  let requestFilter;
  ProjectMentorRequest.findOne = async (filter) => {
    requestFilter = filter;
    return null;
  };

  try {
    const res = response();
    await respondToMentorRequest(
      {
        params: { requestId: "request-id" },
        body: { status: "Accepted" },
        user: { _id: "mentor-id", role: "mentor" },
      },
      res
    );
    assert.equal(res.statusCode, 404);
    assert.equal(requestFilter.mentor, "mentor-id");
  } finally {
    ProjectMentorRequest.findOne = originalFindRequest;
  }
});

test("students and mentors can post questions and comments", async () => {
  const originalFindProject = Project.findById;
  const originalCreateComment = ProjectComment.create;
  const originalCreateActivity = ProjectActivity.create;
  ProjectActivity.create = async (data) => data;
  Project.findById = async () => ({ _id: "project-id" });
  let commentData;
  ProjectComment.create = async (data) => {
    commentData = data;
    return { ...data, populate: async () => {} };
  };

  try {
    const res = response();
    await createProjectComment(
      {
        params: { projectId: "project-id" },
        body: { kind: "question", body: "Can I contribute to the design?" },
        user: { _id: "mentor-id", role: "mentor" },
      },
      res
    );
    assert.equal(res.statusCode, 201);
    assert.equal(commentData.authorModel, "Mentor");
    assert.equal(commentData.kind, "question");
  } finally {
    Project.findById = originalFindProject;
    ProjectComment.create = originalCreateComment;
    ProjectActivity.create = originalCreateActivity;
  }
});
