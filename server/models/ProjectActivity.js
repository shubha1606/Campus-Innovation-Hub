const mongoose = require("mongoose");

const projectActivitySchema = new mongoose.Schema(
  {
    project: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Project",
      required: true,
      index: true,
    },
    actor: {
      type: mongoose.Schema.Types.ObjectId,
      refPath: "actorModel",
      required: true,
    },
    actorModel: {
      type: String,
      enum: ["User", "Mentor"],
      required: true,
    },
    action: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 300,
    },
    targetId: mongoose.Schema.Types.ObjectId,
    targetType: {
      type: String,
      enum: ["application", "update", "comment", "mentorRequest", "project", "moderation"],
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("ProjectActivity", projectActivitySchema);
