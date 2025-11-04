import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    discordId: { type: String, unique: true, index: true, required: true },
    username: { type: String, required: true },
    wallet: {
      available: { type: Number, default: 0 },
      escrow: { type: Number, default: 0 }
    },
    stats: {
      wins: { type: Number, default: 0 },
      losses: { type: Number, default: 0 },
      net: { type: Number, default: 0 },
      volume: { type: Number, default: 0 }
    },
    flags: [{ type: String }]
  },
  { timestamps: true }
);

export const User = mongoose.model("User", userSchema);
