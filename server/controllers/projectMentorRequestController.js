const Mentor = require("../models/Mentor");
const Project = require("../models/Project");
const ProjectMentorRequest = require("../models/ProjectMentorRequest");
const { getUserId, isProjectOwner } = require("../utils/projectAccess");
const {
  notifyProjectUser,
  notifyProjectUsers,
  recordProjectActivity,
} = require("../utils/projectEvents");

const requestProjectMentor = async (req, res) => {
  try {
    if (req.user.role !== "student") {
      return res.status(403).json({ message: "Only project owners can invite a mentor" });
    }
    const project = await Project.findById(req.params.projectId);
    if (!project) return res.status(404).json({ message: "Project not found" });
    if (!isProjectOwner(project, req.user)) {
      return res.status(403).json({ message: "Only the project owner can invite a mentor" });
    }
    const mentor = await Mentor.findById(req.body.mentorId);
    if (!mentor) return res.status(404).json({ message: "Mentor not found" });
    const message = typeof req.body.message === "string" ? req.body.message.trim() : "";
    if (!message) return res.status(400).json({ message: "Add a short message explaining the mentorship request" });
    if (message.length > 1000) return res.status(400).json({ message: "Message must be 1000 characters or fewer" });

    let request = await ProjectMentorRequest.findOne({ project: project._id, mentor: mentor._id });
    if (request && request.status !== "Declined") {
      return res.status(409).json({ message: `Mentor request is already ${request.status.toLowerCase()}`, request });
    }
    if (request) {
      request.requestedBy = getUserId(req.user);
      request.message = message;
      request.status = "Pending";
      request.reviewedAt = undefined;
      await request.save();
    } else {
      request = await ProjectMentorRequest.create({
        project: project._id,
        mentor: mentor._id,
        requestedBy: getUserId(req.user),
        message,
      });
    }

    await recordProjectActivity({
      projectId: project._id,
      actor: req.user,
      action: "mentor_requested",
      message: `${req.user.name} requested mentorship for the project`,
      targetId: request._id,
      targetType: "mentorRequest",
    });
    await notifyProjectUser({
      userId: mentor._id,
      userModel: "Mentor",
      req,
      title: "Project mentorship request",
      message: `${req.user.name} invited you to advise on ${project.title}.`,
      link: `/mentor/projects/${project._id}`,
    });
    res.status(201).json({ message: "Mentor request sent", request });
  } catch (error) {
    if (error.name === "ValidationError" || error.name === "CastError") {
      return res.status(400).json({ message: error.message });
    }
    if (error.code === 11000) return res.status(409).json({ message: "This mentor already has a request for the project" });
    res.status(500).json({ message: error.message });
  }
};

const getProjectMentorRequests = async (req, res) => {
  try {
    if (req.user.role === "mentor") {
      const requests = await ProjectMentorRequest.find({ mentor: getUserId(req.user) })
        .populate("project", "title category technologies")
        .populate("requestedBy", "name profileImage")
        .sort({ createdAt: -1 });
      return res.status(200).json(requests);
    }

    const project = await Project.findById(req.params.projectId);
    if (!project) return res.status(404).json({ message: "Project not found" });
    if (!isProjectOwner(project, req.user) && req.user.role !== "admin") {
      return res.status(403).json({ message: "Only the project owner can view mentor requests" });
    }
    const requests = await ProjectMentorRequest.find({ project: project._id })
      .populate("mentor", "name expertise company experience profileImage")
      .sort({ createdAt: -1 });
    res.status(200).json(requests);
  } catch (error) {
    if (error.name === "CastError") return res.status(400).json({ message: error.message });
    res.status(500).json({ message: error.message });
  }
};

const respondToMentorRequest = async (req, res) => {
  try {
    if (req.user.role !== "mentor") {
      return res.status(403).json({ message: "Only the invited mentor can respond" });
    }
    if (!["Accepted", "Declined"].includes(req.body.status)) {
      return res.status(400).json({ message: "Status must be Accepted or Declined" });
    }
    const request = await ProjectMentorRequest.findOne({
      _id: req.params.requestId,
      mentor: getUserId(req.user),
    });
    if (!request) return res.status(404).json({ message: "Mentor request not found" });
    if (request.status !== "Pending") return res.status(409).json({ message: "This request was already reviewed" });
    const project = await Project.findById(request.project);
    if (!project) return res.status(404).json({ message: "Project not found" });

    request.status = req.body.status;
    request.reviewedAt = new Date();
    await request.save();
    await recordProjectActivity({
      projectId: project._id,
      actor: req.user,
      action: `mentor_request_${req.body.status.toLowerCase()}`,
      message: `${req.user.name} ${req.body.status.toLowerCase()} the mentorship request`,
      targetId: request._id,
      targetType: "mentorRequest",
    });
    await notifyProjectUsers({
      project,
      actor: req.user,
      req,
      title: `Mentor ${req.body.status.toLowerCase()}`,
      message: `${req.user.name} ${req.body.status.toLowerCase()} the mentorship request for ${project.title}.`,
      link: `/student/projects/${project._id}`,
    });
    res.status(200).json({ message: `Request ${req.body.status.toLowerCase()}`, request });
  } catch (error) {
    if (error.name === "ValidationError" || error.name === "CastError") {
      return res.status(400).json({ message: error.message });
    }
    res.status(500).json({ message: error.message });
  }
};

module.exports = {
  getProjectMentorRequests,
  requestProjectMentor,
  respondToMentorRequest,
};
