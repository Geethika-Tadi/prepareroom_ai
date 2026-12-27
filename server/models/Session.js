import mongoose from "mongoose";

const resultSchema = new mongoose.Schema(
  {
    q: String,
    type: String,
    hint: String,
    a: String,
    code: { type: String, default: "" },
    codeLang: { type: String, default: "" },
    score: Number,
    strengths: String,
    improve: String,
    ideal: String,
    topics: String,
    secs: Number,
    wpm: { type: Number, default: 0 },
    fillerCount: { type: Number, default: 0 },
    fluencyScore: { type: Number, default: 0 },
    fluencyFeedback: { type: String, default: "" },
  },
  { _id: false }
);

const sessionSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    role: String,
    company: { type: String, default: "General" },
    experience: String,
    focus: { type: String, default: "mixed" },
    avg: Number,
    avgFluency: { type: Number, default: 0 },
    results: [resultSchema],
  },
  { timestamps: true }
);

export default mongoose.model("Session", sessionSchema);
