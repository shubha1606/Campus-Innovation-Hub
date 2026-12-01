const Project = require("../models/Project");
const ProjectActivity = require("../models/ProjectActivity");
const { notifyProjectUsers } = require("../utils/projectEvents");
const { canManageProject, canViewProject } = require("../utils/projectAccess");

function isHttpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && Boolean(url.hostname);
  } catch {
    return false;
  }
}

const getProjectActivity = async (req, res) => {
  try {
    const project = await Project.findById(req.params.projectId);
    if (!project) return res.status(404).json({ message: "Project not found" });
    if (!canViewProject(project, req.user)) return res.status(404).json({ message: "Project not found" });
    const activity = await ProjectActivity.find({ project: project._id })
      .populate("actor", "name profileImage")
      .sort({ createdAt: -1 })
      .limit(50);
    res.status(200).json(activity);
  } catch (error) {
    if (error.name === "CastError") return res.status(400).json({ message: error.message });
    res.status(500).json({ message: error.message });
  }
};

const updateProjectSettings = async (req, res) => {
  try {
    const project = await Project.findById(req.params.projectId);
    if (!project) return res.status(404).json({ message: "Project not found" });
    if (!canManageProject(project, req.user)) {
      return res.status(403).json({ message: "Only the project owner or an admin can change project settings" });
    }

    if (req.body.applicationsOpen !== undefined) {
      if (typeof req.body.applicationsOpen !== "boolean") {
        return res.status(400).json({ message: "applicationsOpen must be a boolean" });
      }
      project.applicationsOpen = req.body.applicationsOpen;
    }
    if (req.body.hidden !== undefined) {
      if (typeof req.body.hidden !== "boolean") {
        return res.status(400).json({ message: "hidden must be a boolean" });
      }
      project.hidden = req.body.hidden;
    }
    if (req.body.maxTeamMembers !== undefined) {
      const capacity = Number(req.body.maxTeamMembers);
      if (!Number.isInteger(capacity) || capacity < 1 || capacity > 50) {
        return res.status(400).json({ message: "Team capacity must be between 1 and 50" });
      }
      const currentMembers = project.teamMembers.length + 1;
      if (capacity < currentMembers) {
        return res.status(400).json({ message: "Capacity cannot be lower than the current team size" });
      }
      project.maxTeamMembers = capacity;
    }
    if (req.body.neededRoles !== undefined) {
      if (!Array.isArray(req.body.neededRoles) || req.body.neededRoles.length > 20) {
        return res.status(400).json({ message: "Provide up to 20 needed roles" });
      }
      project.neededRoles = req.body.neededRoles
        .filter((role) => typeof role === "string")
        .map((role) => role.trim())
        .filter(Boolean);
    }
    if (req.body.showcase !== undefined) {
      if (!req.body.showcase || typeof req.body.showcase !== "object" || Array.isArray(req.body.showcase)) {
        return res.status(400).json({ message: "Showcase must be an object" });
      }
      project.showcase = project.showcase || {};
      for (const field of ["summary", "outcomes"]) {
        if (req.body.showcase[field] !== undefined) project.showcase[field] = req.body.showcase[field];
      }
      if (req.body.showcase.imageUrls !== undefined) {
        if (!Array.isArray(req.body.showcase.imageUrls) || req.body.showcase.imageUrls.length > 10) {
          return res.status(400).json({ message: "Showcase supports up to 10 image URLs" });
        }
        project.showcase.imageUrls = req.body.showcase.imageUrls
          .filter((url) => typeof url === "string")
          .map((url) => url.trim())
          .filter(Boolean);
        if (project.showcase.imageUrls.some((url) => !isHttpsUrl(url))) {
          return res.status(400).json({ message: "Showcase images must use HTTPS URLs" });
        }
      }
      if (req.body.showcase.featured !== undefined) {
        if (typeof req.body.showcase.featured !== "boolean") {
          return res.status(400).json({ message: "Showcase featured value must be a boolean" });
        }
        project.showcase.featured = req.body.showcase.featured;
      }
    }
    await project.save();

    await ProjectActivity.create({
      project: project._id,
      actor: req.user._id,
      actorModel: req.user.role === "mentor" ? "Mentor" : "User",
      action: "project_settings_updated",
      message: `${req.user.name} updated project settings`,
      targetType: "project",
    });
    await notifyProjectUsers({
      project,
      actor: req.user,
      req,
      title: "Project settings changed",
      message: `${req.user.name} updated settings for ${project.title}.`,
      link: `/student/projects/${project._id}`,
    });
    res.status(200).json({ message: "Project settings updated", project });
  } catch (error) {
    if (error.name === "ValidationError" || error.name === "CastError") {
      return res.status(400).json({ message: error.message });
    }
    res.status(500).json({ message: error.message });
  }
};

const getFeaturedProjects = async (req, res) => {
  try {
    const projects = await Project.find({
      "showcase.featured": true,
      hidden: { $ne: true },
    })
      .populate("createdBy", "name profileImage")
      .sort({ updatedAt: -1 })
      .limit(30);
    res.status(200).json(projects);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

module.exports = { getFeaturedProjects, getProjectActivity, updateProjectSettings };
