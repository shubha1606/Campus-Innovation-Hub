const Project = require("../models/Project");
const ProjectUpdate = require("../models/ProjectUpdate");
const {
  canContributeToProject,
  canManageProject,
  canViewProject,
  getUserId,
} = require("../utils/projectAccess");
const { notifyProjectUsers, recordProjectActivity } = require("../utils/projectEvents");

const getProjectUpdates = async (req, res) => {
  try {
    const project = await Project.findById(req.params.projectId);
    if (!project) return res.status(404).json({ message: "Project not found" });
    if (!canViewProject(project, req.user)) return res.status(404).json({ message: "Project not found" });

    const updates = await ProjectUpdate.find({
      project: project._id,
      ...(canManageProject(project, req.user) ? {} : { hidden: { $ne: true } }),
    })
      .populate("author", "name profileImage")
      .populate("assignee", "name profileImage")
      .sort({ createdAt: -1 });
    res.status(200).json(updates);
  } catch (error) {
    if (error.name === "CastError") return res.status(400).json({ message: error.message });
    res.status(500).json({ message: error.message });
  }
};

const createProjectUpdate = async (req, res) => {
  try {
    const project = await Project.findById(req.params.projectId);
    if (!project) return res.status(404).json({ message: "Project not found" });
    if (!canContributeToProject(project, req.user)) {
      return res.status(403).json({ message: "Only project members can post updates" });
    }

    const type = req.body.type || "update";
    const assigneeId = req.body.assignee?.toString();
    const isMemberAssignee = assigneeId && project.teamMembers.some(
      (member) => member.toString() === assigneeId
    );
    if (assigneeId && !isMemberAssignee && project.createdBy.toString() !== assigneeId) {
      return res.status(400).json({ message: "Milestones can only be assigned to project members" });
    }
    const update = await ProjectUpdate.create({
      project: project._id,
      author: getUserId(req.user),
      type,
      title: req.body.title,
      body: req.body.body,
      status: req.body.status || (type === "milestone" ? "planned" : "in_progress"),
      dueDate: req.body.dueDate || undefined,
      assignee: req.body.assignee || null,
    });
    await recordProjectActivity({
      projectId: project._id,
      actor: req.user,
      action: type === "milestone" ? "milestone_created" : "update_posted",
      message: `${req.user.name} ${type === "milestone" ? "added a milestone" : "posted an update"}: ${update.title}`,
      targetId: update._id,
      targetType: "update",
    });
    await notifyProjectUsers({
      project,
      actor: req.user,
      req,
      title: type === "milestone" ? "New project milestone" : "Project update",
      message: `${req.user.name} ${type === "milestone" ? "added a milestone" : "posted an update"} in ${project.title}.`,
      link: `/student/projects/${project._id}`,
    });
    res.status(201).json({ message: "Project update created", update });
  } catch (error) {
    if (error.name === "ValidationError" || error.name === "CastError") {
      return res.status(400).json({ message: error.message });
    }
    res.status(500).json({ message: error.message });
  }
};

const updateProjectUpdate = async (req, res) => {
  try {
    const update = await ProjectUpdate.findById(req.params.updateId);
    if (!update || update.project.toString() !== req.params.projectId.toLowerCase()) {
      return res.status(404).json({ message: "Project update not found" });
    }

    const project = await Project.findById(update.project);
    if (!project) return res.status(404).json({ message: "Project not found" });
    if (!canViewProject(project, req.user)) return res.status(404).json({ message: "Project not found" });
    if (!canContributeToProject(project, req.user)) {
      return res.status(403).json({ message: "Only project members can update milestones" });
    }

    const previousStatus = update.status;
    const previousAssignee = update.assignee?.toString();
    for (const field of ["type", "title", "body", "status", "dueDate"]) {
      if (req.body[field] !== undefined) update[field] = req.body[field];
    }
    if (req.body.assignee !== undefined) {
      const assigneeId = req.body.assignee?.toString();
      const isMember = assigneeId && project.teamMembers.some(
        (member) => member.toString() === assigneeId
      );
      if (assigneeId && !isMember && project.createdBy.toString() !== assigneeId) {
        return res.status(400).json({ message: "Milestones can only be assigned to project members" });
      }
      update.assignee = assigneeId || null;
    }
    await update.save();
    if (req.body.status && req.body.status !== previousStatus) {
      await recordProjectActivity({
        projectId: project._id,
        actor: req.user,
        action: "milestone_status_changed",
        message: `${req.user.name} marked "${update.title}" ${req.body.status.replace("_", " ")}`,
        targetId: update._id,
        targetType: "update",
      });
      await notifyProjectUsers({
        project,
        actor: req.user,
        req,
        title: "Milestone updated",
        message: `"${update.title}" is now ${req.body.status.replace("_", " ")}.`,
        link: `/student/projects/${project._id}`,
      });
    }
    if (req.body.assignee && req.body.assignee.toString() !== previousAssignee) {
      await notifyProjectUsers({
        project,
        actor: req.user,
        req,
        title: "Milestone assignment changed",
        message: `${req.user.name} updated an assignment in ${project.title}.`,
        link: `/student/projects/${project._id}`,
      });
    }
    res.status(200).json({ message: "Project update saved", update });
  } catch (error) {
    if (error.name === "ValidationError" || error.name === "CastError") {
      return res.status(400).json({ message: error.message });
    }
    res.status(500).json({ message: error.message });
  }
};

const deleteProjectUpdate = async (req, res) => {
  try {
    const update = await ProjectUpdate.findById(req.params.updateId);
    if (!update || update.project.toString() !== req.params.projectId.toLowerCase()) {
      return res.status(404).json({ message: "Project update not found" });
    }

    const project = await Project.findById(update.project);
    if (!project) return res.status(404).json({ message: "Project not found" });
    if (!canViewProject(project, req.user)) return res.status(404).json({ message: "Project not found" });
    if (!canContributeToProject(project, req.user)) {
      return res.status(403).json({ message: "Only project members can delete updates" });
    }

    await update.deleteOne();
    res.status(200).json({ message: "Project update deleted" });
  } catch (error) {
    if (error.name === "CastError") return res.status(400).json({ message: error.message });
    res.status(500).json({ message: error.message });
  }
};

const moderateProjectUpdate = async (req, res) => {
  try {
    const update = await ProjectUpdate.findById(req.params.updateId);
    if (!update || update.project.toString() !== req.params.projectId.toLowerCase()) {
      return res.status(404).json({ message: "Project update not found" });
    }
    const project = await Project.findById(update.project);
    if (!project) return res.status(404).json({ message: "Project not found" });
    if (!canViewProject(project, req.user)) return res.status(404).json({ message: "Project not found" });
    if (req.user.role !== "admin" && project.createdBy.toString() !== getUserId(req.user)) {
      return res.status(403).json({ message: "Only the project owner or an admin can moderate updates" });
    }
    update.hidden = req.body.hidden === true;
    await update.save();
    res.status(200).json({ message: update.hidden ? "Update hidden" : "Update restored", update });
  } catch (error) {
    if (error.name === "CastError") return res.status(400).json({ message: error.message });
    res.status(500).json({ message: error.message });
  }
};

module.exports = {
  createProjectUpdate,
  deleteProjectUpdate,
  getProjectUpdates,
  updateProjectUpdate,
  moderateProjectUpdate,
};
