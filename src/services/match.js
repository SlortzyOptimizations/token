import { ChannelType, PermissionFlagsBits } from "discord.js";
import { ulid } from "ulid";
import { Match } from "../models/Match.js";
import { ensureUser, lockEscrow, refundEscrow, settleMatch } from "./economy.js";
import { config } from "../config.js";

export async function createOrGetMatchesCategory(guild) {
  const name = config.MATCH_CATEGORY_NAME || "Matches";
  let category = guild.channels.cache.find(
    (channel) => channel.type === ChannelType.GuildCategory && channel.name === name
  );
  if (!category) {
    category = await guild.channels.create({ name, type: ChannelType.GuildCategory });
  }
  return category;
}

export async function createPrivateMatchChannel(guild, challenger, opponent, matchId, staffRoleId) {
  const category = await createOrGetMatchesCategory(guild);
  const overwrites = [
    { id: guild.roles.everyone, deny: [PermissionFlagsBits.ViewChannel] },
    {
      id: challenger.id,
      allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory]
    },
    {
      id: opponent.id,
      allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory]
    }
  ];
  if (staffRoleId) {
    overwrites.push({
      id: staffRoleId,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.ManageChannels
      ]
    });
  }

  const channel = await guild.channels.create({
    name: `match-${matchId.slice(-6).toLowerCase()}`,
    type: ChannelType.GuildText,
    parent: category.id,
    permissionOverwrites: overwrites
  });
  return channel;
}

export async function challenge({ guild, challenger, opponent, stake }) {
  if (opponent.bot || opponent.id === challenger.id) throw new Error("Adversaire invalide");

  await ensureUser(challenger);
  await ensureUser(opponent);

  const matchId = ulid();
  await lockEscrow(challenger.id, stake, matchId, challenger.id);

  const match = await Match.create({
    matchId,
    challengerId: challenger.id,
    opponentId: opponent.id,
    stake,
    feeRate: config.FEE_RATE_NUM,
    status: "pending",
    logs: [{ actorId: challenger.id, action: "challenge", note: `stake=${stake}` }]
  });

  const channel = await createPrivateMatchChannel(guild, challenger, opponent, matchId, config.STAFF_ROLE_ID);
  match.channelId = channel.id;
  await match.save();

  return { match, channel };
}

export async function accept({ actor, match }) {
  if (match.status !== "pending") throw new Error("Le match ne peut pas être accepté (état)");
  if (actor.id !== match.opponentId) throw new Error("Seul l’adversaire peut accepter");
  await lockEscrow(match.opponentId, match.stake, match.matchId, actor.id);
  match.status = "accepted";
  match.logs.push({ actorId: actor.id, action: "accept" });
  await match.save();
  return match;
}

export async function cancel({ actor, match }) {
  if (!["pending", "accepted"].includes(match.status)) throw new Error("Le match ne peut pas être annulé");
  if (![match.challengerId, match.opponentId].includes(actor.id)) throw new Error("Seuls les joueurs peuvent annuler");

  if (match.status === "pending") {
    await refundEscrow(match.challengerId, match.stake, match.matchId, actor.id);
  } else if (match.status === "accepted") {
    await refundEscrow(match.challengerId, match.stake, match.matchId, actor.id);
    await refundEscrow(match.opponentId, match.stake, match.matchId, actor.id);
  }
  match.status = "cancelled";
  match.logs.push({ actorId: actor.id, action: "cancel" });
  await match.save();
  return match;
}

export async function reportResult({ actor, match, winner }) {
  if (!["accepted", "in_progress", "awaiting_confirmation"].includes(match.status)) {
    throw new Error("Le match ne peut pas être rapporté");
  }
  match.status = "awaiting_confirmation";
  if (winner.id === match.challengerId) {
    match.winnerId = match.challengerId;
    match.loserId = match.opponentId;
  } else if (winner.id === match.opponentId) {
    match.winnerId = match.opponentId;
    match.loserId = match.challengerId;
  } else {
    throw new Error("Gagnant invalide");
  }
  const key = actor.id === match.challengerId ? "challenger" : "opponent";
  match.confirmations[key] = true;
  match.logs.push({ actorId: actor.id, action: "report", note: `winner=${winner.id}` });
  await match.save();
  return match;
}

export async function confirmResult({ actor, match, agree }) {
  if (match.status !== "awaiting_confirmation") throw new Error("Aucune confirmation en attente");
  const key = actor.id === match.challengerId ? "challenger" : actor.id === match.opponentId ? "opponent" : null;
  if (!key) throw new Error("Seuls les joueurs confirment");
  if (!agree) {
    match.status = "disputed";
    match.logs.push({ actorId: actor.id, action: "dispute" });
    await match.save();
    return { match, settled: false };
  }
  match.confirmations[key] = true;

  if (match.confirmations.challenger && match.confirmations.opponent) {
    const { toWinner, fee } = await settleMatch({
      winnerId: match.winnerId,
      loserId: match.loserId,
      stake: match.stake,
      feeRate: match.feeRate,
      matchId: match.matchId
    });
    match.status = "completed";
    match.payouts = { toWinner, fee };
    match.logs.push({ actorId: "system", action: "settled", note: `payout=${toWinner} fee=${fee}` });
    await match.save();
    return { match, settled: true };
  }

  match.logs.push({ actorId: actor.id, action: "confirm" });
  await match.save();
  return { match, settled: false };
}
