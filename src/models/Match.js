import mongoose from "mongoose";

const matchSchema = new mongoose.Schema(
  {
    matchId: { type: String, unique: true, index: true, required: true },
    challengerId: { type: String, required: true },
    opponentId: { type: String, required: true },
    stake: { type: Number, required: true },
    feeRate: { type: Number, default: 0.2 },
    status: {
      type: String,
      enum: [
        "pending",
        "accepted",
        "in_progress",
        "awaiting_confirmation",
        "completed",
        "disputed",
        "cancelled",
        "expired"
      ],
      default: "pending",
      index: true
    },
    winnerId: String,
    loserId: String,
    confirmations: {
      challenger: { type: Boolean, default: false },
      opponent: { type: Boolean, default: false }
    },
    channelId: String,
    payouts: {
      toWinner: Number,
      fee: Number
    },
    logs: [
      {
        at: { type: Date, default: Date.now },
        actorId: String,
        action: String,
        note: String
      }
    ]
  },
  { timestamps: true }
);

export const Match = mongoose.model("Match", matchSchema);
