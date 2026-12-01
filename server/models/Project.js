const mongoose = require("mongoose");

const projectSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      required: true,
    },
    technologies: [
      {
        type: String,
        trim: true,
      },
    ],
    category: {
      type: String,
      trim: true,
    },
    projectType: {
      type: String,
      enum: ["Individual", "Group"],
      default: "Individual",
    },
    maxTeamMembers: {
      type: Number,
      min: 1,
      max: 50,
      default: 5,
    },
    applicationsOpen: {
      type: Boolean,
      default: true,
    },
    hidden: {
      type: Boolean,
      default: false,
    },
    neededRoles: [
      {
        type: String,
        trim: true,
        maxlength: 60,
      },
    ],
    showcase: {
      summary: { type: String, trim: true, maxlength: 1500 },
      outcomes: { type: String, trim: true, maxlength: 2000 },
      imageUrls: [{ type: String, trim: true }],
      featured: { type: Boolean, default: false },
    },
    teamMembers: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
    githubUrl: {
      type: String,
      trim: true,
    },
    liveDemoUrl: {
      type: String,
      trim: true,
    },
    image: {
      type: String,
      trim: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model("Project", projectSchema);