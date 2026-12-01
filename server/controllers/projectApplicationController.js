const Project = require("../models/Project");
const ProjectApplication = require("../models/ProjectApplication");
const { canViewProject, getUserId, isProjectOwner } = require("../utils/projectAccess");
const { notifyProjectUser, recordProjectActivity } = require("../utils/projectEvents");

const createProjectApplication = async (req, res) => {
  try {
    if (req.user.role !== "student") {
      return res.status(403).json({ message: "Only students can request to join projects" });
    }

    const project = await Project.findById(req.params.projectId);
    if (!project) return res.status(404).json({ message: "Project not found" });
    if (!canViewProject(project, req.user)) return res.status(404).json({ message: "Project not found" });
    if (project.projectType !== "Group") {
      return res.status(400).json({ message: "Only group projects accept applications" });
    }
    if (!project.applicationsOpen) {
      return res.status(400).json({ message: "This project is not accepting applications" });
    }
    if (project.teamMembers.length + 1 >= project.maxTeamMembers) {
      return res.status(400).json({ message: "This project has reached its team capacity" });
    }
    if (isProjectOwner(project, req.user)) {
      return res.status(400).json({ message: "You cannot apply to your own project" });
    }
    if (project.teamMembers.some((member) => member.toString() === getUserId(req.user))) {
      return res.status(409).json({ message: "You are already a project member" });
    }

    const message = typeof req.body.message === "string" ? req.body.message.trim() : "";
    if (message.length > 1000) {
      return res.status(400).json({ message: "Application message must be 1000 characters or fewer" });
    }
    const requestedRole = typeof req.body.requestedRole === "string"
      ? req.body.requestedRole.trim()
      : "";
    if (requestedRole.length > 60) {
      return res.status(400).json({ message: "Requested role must be 60 characters or fewer" });
    }
    if (requestedRole && project.neededRoles.length > 0 && !project.neededRoles.includes(requestedRole)) {
      return res.status(400).json({ message: "Select one of the project’s needed roles" });
    }

    let application = await ProjectApplication.findOne({
      project: project._id,
      applicant: getUserId(req.user),
    });

    if (application && application.status !== "Declined") {
      return res.status(409).json({
        message: `Your application is already ${application.status.toLowerCase()}`,
        application,
      });
    }

    if (application) {
      application.message = message;
      application.requestedRole = requestedRole || undefined;
      application.status = "Pending";
      application.reviewedAt = undefined;
      await application.save();
    } else {
      application = await ProjectApplication.create({
        project: project._id,
        applicant: getUserId(req.user),
        message,
        requestedRole: requestedRole || undefined,
      });
    }

    await recordProjectActivity({
      projectId: project._id,
      actor: req.user,
      action: "application_submitted",
      message: `${req.user.name} requested to join the project`,
      targetId: application._id,
      targetType: "application",
    });
    await notifyProjectUser({
      userId: project.createdBy,
      req,
      title: "New team application",
      message: `${req.user.name} requested to join ${project.title}.`,
      link: `/student/projects/${project._id}`,
    });
    res.status(201).json({ message: "Join request sent", application });
  } catch (error) {
    if (error.name === "ValidationError" || error.name === "CastError") {
      return res.status(400).json({ message: error.message });
    }
    if (error.code === 11000) {
      return res.status(409).json({ message: "You already have an application for this project" });
    }
    res.status(500).json({ message: error.message });
  }
};

const getMyProjectApplication = async (req, res) => {
  try {
    if (req.user.role !== "student") {
      return res.status(403).json({ message: "Only students can view their join requests" });
    }

    const project = await Project.findById(req.params.projectId);
    if (!project) return res.status(404).json({ message: "Project not found" });
    if (!canViewProject(project, req.user)) return res.status(404).json({ message: "Project not found" });

    const application = await ProjectApplication.findOne({
      project: project._id,
      applicant: getUserId(req.user),
    });
    res.status(200).json(application);
  } catch (error) {
    if (error.name === "CastError") return res.status(400).json({ message: error.message });
    res.status(500).json({ message: error.message });
  }
};

const getProjectApplications = async (req, res) => {
  try {
    const project = await Project.findById(req.params.projectId);
    if (!project) return res.status(404).json({ message: "Project not found" });
    if (!canViewProject(project, req.user)) return res.status(404).json({ message: "Project not found" });
    if (!isProjectOwner(project, req.user) && req.user.role !== "admin") {
      return res.status(403).json({ message: "Only the project owner can review applications" });
    }

    const applications = await ProjectApplication.find({ project: project._id })
      .populate("applicant", "name skills interests profileImage")
      .sort({ createdAt: -1 });
    res.status(200).json(applications);
  } catch (error) {
    if (error.name === "CastError") return res.status(400).json({ message: error.message });
    res.status(500).json({ message: error.message });
  }
};

const reviewProjectApplication = async (req, res) => {
  try {
    const { status } = req.body;
    if (!["Approved", "Declined"].includes(status)) {
      return res.status(400).json({ message: "Application status must be Approved or Declined" });
    }

    const project = await Project.findById(req.params.projectId);
    if (!project) return res.status(404).json({ message: "Project not found" });
    if (!isProjectOwner(project, req.user) && req.user.role !== "admin") {
      return res.status(403).json({ message: "Only the project owner can review applications" });
    }

    const application = await ProjectApplication.findOne({
      _id: req.params.applicationId,
      project: project._id,
    });
    if (!application) return res.status(404).json({ message: "Application not found" });
    if (application.status !== "Pending") {
      return res.status(409).json({ message: "This application has already been reviewed" });
    }

    if (status === "Approved") {
      const currentMembers = project.teamMembers.length + 1;
      if (currentMembers >= project.maxTeamMembers) {
        return res.status(409).json({ message: "This project has reached its team capacity" });
      }
      const alreadyMember = project.teamMembers.some(
        (member) => member.toString() === application.applicant.toString()
      );
      if (!alreadyMember) {
        const updatedProject = await Project.findOneAndUpdate(
          {
            _id: project._id,
            teamMembers: { $ne: application.applicant },
            $expr: {
              $lt: [
                { $add: [{ $size: { $ifNull: ["$teamMembers", []] } }, 1] },
                { $ifNull: ["$maxTeamMembers", 5] },
              ],
            },
          },
          { $addToSet: { teamMembers: application.applicant } },
          { new: true }
        );
        if (!updatedProject) {
          return res.status(409).json({ message: "This project has reached its team capacity or the student is already a member" });
        }
      }
    }

    application.status = status;
    application.reviewedAt = new Date();
    await application.save();
    await recordProjectActivity({
      projectId: project._id,
      actor: req.user,
      action: status === "Approved" ? "application_approved" : "application_declined",
      message: `A team application was ${status.toLowerCase()}`,
      targetId: application._id,
      targetType: "application",
    });
    await notifyProjectUser({
      userId: application.applicant,
      req,
      title: `Join request ${status.toLowerCase()}`,
      message: `Your request to join ${project.title} was ${status.toLowerCase()}.`,
      link: `/student/projects/${project._id}`,
    });
    res.status(200).json({ message: `Application ${status.toLowerCase()}`, application });
  } catch (error) {
    if (error.name === "ValidationError" || error.name === "CastError") {
      return res.status(400).json({ message: error.message });
    }
    res.status(500).json({ message: error.message });
  }
};

const getGroupProjects = async (req, res) => {
  try {
    if (req.user.role !== "student") {
      return res.status(403).json({ message: "Only students can browse group projects" });
    }

    const query = { projectType: "Group", hidden: { $ne: true } };
    if (req.query.category) query.category = req.query.category;
    if (req.query.neededRole) query.neededRoles = req.query.neededRole;
    if (req.query.technology) query.technologies = req.query.technology;
    if (req.query.openOnly === "true") query.applicationsOpen = true;
    if (req.query.hasSpots === "true") {
      query.$expr = {
        $lt: [
          { $add: [{ $size: { $ifNull: ["$teamMembers", []] } }, 1] },
          { $ifNull: ["$maxTeamMembers", 5] },
        ],
      };
    }
    if (req.query.search) {
      const search = String(req.query.search).trim().slice(0, 100)
        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (search) {
        query.$or = [
          { title: { $regex: search, $options: "i" } },
          { description: { $regex: search, $options: "i" } },
          { technologies: { $regex: search, $options: "i" } },
          { neededRoles: { $regex: search, $options: "i" } },
        ];
      }
    }

    const projects = await Project.find(query)
      .populate("createdBy", "name profileImage")
      .populate("teamMembers", "name")
      .sort({ createdAt: -1 });
    const projectIds = projects.map((project) => project._id);
    const applications = await ProjectApplication.find({
      applicant: getUserId(req.user),
      project: { $in: projectIds },
    }).select("project status");
    const applicationStatus = new Map(
      applications.map((application) => [
        application.project.toString(),
        application.status,
      ])
    );

    res.status(200).json(
      projects.map((project) => ({
        ...project.toObject(),
        applicationStatus: applicationStatus.get(project._id.toString()) || null,
        spotsRemaining: Math.max(0, project.maxTeamMembers - project.teamMembers.length - 1),
      }))
    );
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

module.exports = {
  createProjectApplication,
  getGroupProjects,
  getMyProjectApplication,
  getProjectApplications,
  reviewProjectApplication,
};
