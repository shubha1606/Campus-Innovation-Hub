const mongoose = require("mongoose");

const projectMentorRequestSchema = new mongoose.Schema(
  {
    project: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Project",
      required: true,
    },
    mentor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Mentor",
      required: true,
    },
    requestedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    message: {
      type: String,
      trim: true,
      maxlength: 1000,
    },
    status: {
      type: String,
      enum: ["Pending", "Accepted", "Declined"],
      default: "Pending",
    },
    reviewedAt: Date,
  },
  { timestamps: true }
);

projectMentorRequestSchema.index({ project: 1, mentor: 1 }, { unique: true });

module.exports = mongoose.model("ProjectMentorRequest", projectMentorRequestSchema);
