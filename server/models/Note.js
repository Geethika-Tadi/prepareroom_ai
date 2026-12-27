import mongoose from "mongoose";

const noteSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    title: { type: String, default: "", trim: true, maxlength: 160 },
    category: { type: String, default: "General", trim: true },
    text: { type: String, required: true, maxlength: 12000 },
  },
  { timestamps: true }
);

export default mongoose.model("Note", noteSchema);
