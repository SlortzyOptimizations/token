import mongoose from "mongoose";

const txSchema = new mongoose.Schema(
  {
    txId: { type: String, unique: true, index: true, required: true },
    userId: { type: String, index: true, required: true },
    type: {
      type: String,
      enum: ["credit", "debit", "escrow_lock", "escrow_release", "payout", "fee", "refund"],
      required: true
    },
    amount: { type: Number, required: true },
    matchId: String,
    prevBalance: Number,
    newBalance: Number,
    note: String,
    actorId: String
  },
  { timestamps: true }
);

export const Transaction = mongoose.model("Transaction", txSchema);
