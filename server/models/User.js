import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true },
    savedResume: { type: String, default: "", maxlength: 12000 },
    savedResumeName: { type: String, default: "", trim: true, maxlength: 160 },
    targetRole: { type: String, default: "", trim: true, maxlength: 120 },
    targetCompany: { type: String, default: "", trim: true, maxlength: 120 },
  },
  { timestamps: true }
);

export default mongoose.model("User", userSchema);
