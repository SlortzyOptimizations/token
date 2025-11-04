import { ulid } from "ulid";
import { User } from "../models/User.js";
import { Transaction } from "../models/Transaction.js";

export async function ensureUser(discordUser) {
  const discordId = discordUser.id ?? discordUser;
  const username = discordUser.username ?? String(discordUser);
  let user = await User.findOne({ discordId });
  if (!user) {
    user = await User.create({ discordId, username, wallet: { available: 0, escrow: 0 } });
  } else if (user.username !== username && discordUser.username) {
    user.username = username;
    await user.save();
  }
  return user;
}

async function logTx({ userId, type, amount, matchId, note, actorId, prevBalance, newBalance }) {
  const txId = ulid();
  await Transaction.create({ txId, userId, type, amount, matchId, note, actorId, prevBalance, newBalance });
}

export async function getBalance(discordId) {
  const user = await ensureUser(discordId);
  return { available: user.wallet.available, escrow: user.wallet.escrow };
}

export async function adminCredit(discordId, amount, actorId, note = "admin credit") {
  const user = await ensureUser(discordId);
  const prev = user.wallet.available;
  user.wallet.available += amount;
  await user.save();
  await logTx({
    userId: discordId,
    type: "credit",
    amount,
    matchId: undefined,
    note,
    actorId,
    prevBalance: prev,
    newBalance: user.wallet.available
  });
  return user.wallet.available;
}

export async function adminDebit(discordId, amount, actorId, note = "admin debit") {
  const user = await ensureUser(discordId);
  if (user.wallet.available < amount) throw new Error("Solde insuffisant");
  const prev = user.wallet.available;
  user.wallet.available -= amount;
  await user.save();
  await logTx({
    userId: discordId,
    type: "debit",
    amount: -amount,
    matchId: undefined,
    note,
    actorId,
    prevBalance: prev,
    newBalance: user.wallet.available
  });
  return user.wallet.available;
}

export async function lockEscrow(discordId, amount, matchId, actorId) {
  const res = await User.updateOne(
    { discordId, "wallet.available": { $gte: amount } },
    { $inc: { "wallet.available": -amount, "wallet.escrow": amount } }
  );
  if (res.modifiedCount !== 1) throw new Error("Solde insuffisant pour bloquer la mise");
  const user = await ensureUser(discordId);
  await logTx({
    userId: discordId,
    type: "escrow_lock",
    amount,
    matchId,
    note: "lock",
    actorId,
    prevBalance: user.wallet.available + amount,
    newBalance: user.wallet.available
  });
}

export async function refundEscrow(discordId, amount, matchId, actorId) {
  const res = await User.updateOne(
    { discordId, "wallet.escrow": { $gte: amount } },
    { $inc: { "wallet.available": amount, "wallet.escrow": -amount } }
  );
  if (res.modifiedCount !== 1) throw new Error("Escrow insuffisant");
  const user = await ensureUser(discordId);
  await logTx({
    userId: discordId,
    type: "refund",
    amount,
    matchId,
    note: "refund escrow",
    actorId,
    prevBalance: user.wallet.available - amount,
    newBalance: user.wallet.available
  });
}

export async function settleMatch({ winnerId, loserId, stake, feeRate, matchId, platformSinkUserId = "platform" }) {
  const fee = Math.round(stake * feeRate);
  const toWinnerExtra = stake - fee;

  const winnerResult = await User.updateOne(
    { discordId: winnerId, "wallet.escrow": { $gte: stake } },
    { $inc: { "wallet.escrow": -stake, "wallet.available": stake + toWinnerExtra } }
  );
  if (winnerResult.modifiedCount !== 1) throw new Error("Escrow gagnant insuffisant");

  const loserResult = await User.updateOne(
    { discordId: loserId, "wallet.escrow": { $gte: stake } },
    { $inc: { "wallet.escrow": -stake } }
  );
  if (loserResult.modifiedCount !== 1) throw new Error("Escrow perdant insuffisant");

  const winner = await ensureUser(winnerId);
  await logTx({
    userId: winnerId,
    type: "payout",
    amount: stake + toWinnerExtra,
    matchId,
    note: "payout",
    actorId: matchId,
    prevBalance: winner.wallet.available - (stake + toWinnerExtra),
    newBalance: winner.wallet.available
  });

  const loser = await ensureUser(loserId);
  await logTx({
    userId: loserId,
    type: "fee",
    amount: -fee,
    matchId,
    note: "platform fee",
    actorId: matchId,
    prevBalance: loser.wallet.available,
    newBalance: loser.wallet.available
  });

  if (platformSinkUserId) {
    const prev = (await ensureUser(platformSinkUserId)).wallet.available;
    await User.updateOne(
      { discordId: platformSinkUserId },
      { $inc: { "wallet.available": fee } },
      { upsert: true }
    );
    const sink = await ensureUser(platformSinkUserId);
    await logTx({
      userId: platformSinkUserId,
      type: "fee",
      amount: fee,
      matchId,
      note: "fee intake",
      actorId: matchId,
      prevBalance: prev,
      newBalance: sink.wallet.available
    });
  }

  await User.updateOne(
    { discordId: winnerId },
    { $inc: { "stats.wins": 1, "stats.net": toWinnerExtra, "stats.volume": stake * 2 } }
  );
  await User.updateOne(
    { discordId: loserId },
    { $inc: { "stats.losses": 1, "stats.net": -stake, "stats.volume": stake * 2 } }
  );

  return { toWinner: stake + toWinnerExtra, fee };
}
