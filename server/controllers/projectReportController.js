const Project = require("../models/Project");
const User = require("../models/User");
const ProjectComment = require("../models/ProjectComment");
const ProjectReport = require("../models/ProjectReport");
const ProjectUpdate = require("../models/ProjectUpdate");
const { canViewProject, getUserId } = require("../utils/projectAccess");
const { notifyProjectUser, recordProjectActivity } = require("../utils/projectEvents");

const reportProjectContent = async (req, res) => {
  try {
    if (!["student", "mentor"].includes(req.user.role)) {
      return res.status(403).json({ message: "Only students and mentors can report content" });
    }
    const { targetType, targetId, reason } = req.body;
    if (!["project", "update", "comment"].includes(targetType)) {
      return res.status(400).json({ message: "Choose a project, update, or discussion post to report" });
    }
    if (typeof reason !== "string" || !reason.trim() || reason.trim().length > 1000) {
      return res.status(400).json({ message: "Report reason is required and must be 1000 characters or fewer" });
    }

    const project = await Project.findById(req.params.projectId);
    if (!project) return res.status(404).json({ message: "Project not found" });
    if (!canViewProject(project, req.user)) return res.status(404).json({ message: "Project not found" });
    if (targetType === "project" && project._id.toString() !== targetId) {
      return res.status(400).json({ message: "Reported project does not match the request" });
    }
    if (targetType === "update" && !await ProjectUpdate.exists({ _id: targetId, project: project._id })) {
      return res.status(404).json({ message: "Project update not found" });
    }
    if (targetType === "comment" && !await ProjectComment.exists({ _id: targetId, project: project._id })) {
      return res.status(404).json({ message: "Discussion post not found" });
    }

    const report = await ProjectReport.create({
      project: project._id,
      reporter: getUserId(req.user),
      targetType,
      targetId,
      reason: reason.trim(),
    });
    const admins = await User.find({ role: "admin" }).select("_id");
    await Promise.all(admins.map((admin) => notifyProjectUser({
      userId: admin._id,
      req,
      title: "Project content reported",
      message: `A project item in ${project.title} was reported for review.`,
      link: `/admin/project-reports`,
    })));
    res.status(201).json({ message: "Report submitted for review", report });
  } catch (error) {
    if (error.name === "ValidationError" || error.name === "CastError") {
      return res.status(400).json({ message: error.message });
    }
    if (error.code === 11000) return res.status(409).json({ message: "You have already reported this item" });
    res.status(500).json({ message: error.message });
  }
};

const getProjectReports = async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ message: "Only admins can review content reports" });
    }
    const reports = await ProjectReport.find({ status: "Open" })
      .populate("project", "title")
      .populate("reporter", "name")
      .sort({ createdAt: 1 });
    res.status(200).json(reports);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const reviewProjectReport = async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ message: "Only admins can review content reports" });
    }
    const { status, hideContent } = req.body;
    if (!["Resolved", "Dismissed"].includes(status)) {
      return res.status(400).json({ message: "Report status must be Resolved or Dismissed" });
    }
    const report = await ProjectReport.findById(req.params.reportId);
    if (!report) return res.status(404).json({ message: "Report not found" });
    const project = await Project.findById(report.project);
    if (!project) return res.status(404).json({ message: "Project not found" });

    if (hideContent === true && status === "Resolved") {
      if (report.targetType === "project") project.hidden = true;
      if (report.targetType === "update") {
        await ProjectUpdate.updateOne({ _id: report.targetId, project: project._id }, { hidden: true });
      }
      if (report.targetType === "comment") {
        await ProjectComment.updateOne({ _id: report.targetId, project: project._id }, { hidden: true });
      }
      if (report.targetType === "project") await project.save();
    }

    report.status = status;
    report.reviewedBy = getUserId(req.user);
    report.reviewedAt = new Date();
    await report.save();
    await recordProjectActivity({
      projectId: project._id,
      actor: req.user,
      action: "moderation_reviewed",
      message: `An admin ${hideContent ? "hid reported content" : "reviewed a report"}`,
      targetId: report.targetId,
      targetType: "moderation",
    });
    res.status(200).json({ message: "Report reviewed", report });
  } catch (error) {
    if (error.name === "ValidationError" || error.name === "CastError") {
      return res.status(400).json({ message: error.message });
    }
    res.status(500).json({ message: error.message });
  }
};

module.exports = {
  getProjectReports,
  reportProjectContent,
  reviewProjectReport,
};
