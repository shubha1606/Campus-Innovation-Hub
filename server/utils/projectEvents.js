const ProjectActivity = require("../models/ProjectActivity");
const Notification = require("../models/Notification");

const getActorModel = (user) => (user?.role === "mentor" ? "Mentor" : "User");

async function recordProjectActivity({ projectId, actor, action, message, targetId, targetType }) {
  return ProjectActivity.create({
    project: projectId,
    actor: actor?._id || actor?.id,
    actorModel: getActorModel(actor),
    action,
    message,
    targetId,
    targetType,
  });
}

async function notifyProjectUsers({
  project,
  actor,
  req,
  title,
  message,
  link,
  includeOwner = true,
}) {
  const recipients = new Set();
  if (includeOwner && project.createdBy) recipients.add(project.createdBy.toString());
  for (const member of project.teamMembers || []) {
    recipients.add(member.toString());
  }

  recipients.delete((actor?._id || actor?.id)?.toString());
  if (!recipients.size) return;

  try {
    const notifications = await Notification.insertMany(
      [...recipients].map((userId) => ({
        user: userId,
        userModel: "User",
        type: "project",
        title,
        message,
        link,
      }))
    );

    const io = req?.app?.get("io");
    const onlineUsers = req?.app?.get("onlineUsers");
    if (io && onlineUsers) {
      for (const notification of notifications) {
        const socketId = onlineUsers.get(`User:${notification.user}`);
        if (socketId) io.to(socketId).emit("notification", notification);
      }
    }
  } catch (error) {
    console.error("Project notification error:", error);
  }
}

async function notifyProjectUser({ userId, userModel = "User", req, title, message, link }) {
  try {
    const notification = await Notification.create({
      user: userId,
      userModel,
      type: "project",
      title,
      message,
      link,
    });
    const io = req?.app?.get("io");
    const onlineUsers = req?.app?.get("onlineUsers");
    const socketId = onlineUsers?.get(`${userModel}:${userId}`);
    if (io && socketId) io.to(socketId).emit("notification", notification);
  } catch (error) {
    console.error("Project notification error:", error);
  }
}

module.exports = {
  notifyProjectUsers,
  notifyProjectUser,
  recordProjectActivity,
};
