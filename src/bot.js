import { Client, GatewayIntentBits, Partials, EmbedBuilder } from "discord.js";
import pino from "pino";
import { config } from "./config.js";
import { connectDB } from "./db.js";
import { ensureUser, getBalance, adminCredit, adminDebit } from "./services/economy.js";
import { Match } from "./models/Match.js";
import { challenge, accept, cancel, reportResult, confirmResult } from "./services/match.js";

const log = pino({ level: "info" });

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ],
  partials: [Partials.Channel]
});

client.once("ready", () => {
  log.info({ user: client.user.tag }, "Bot prêt");
});

client.on("interactionCreate", async (interaction) => {
  try {
    if (!interaction.isChatInputCommand()) return;
    const { commandName } = interaction;

    if (commandName === "balance") {
      await ensureUser(interaction.user);
      const balance = await getBalance(interaction.user.id);
      return interaction.reply({
        ephemeral: true,
        content: `Solde: ${balance.available} tokens (bloqués: ${balance.escrow})`
      });
    }

    if (commandName === "admin_credit" || commandName === "admin_debit") {
      if (!config.STAFF_ROLE_ID || !interaction.member.roles.cache.has(config.STAFF_ROLE_ID)) {
        return interaction.reply({ ephemeral: true, content: "Permission refusée" });
      }
      const target = interaction.options.getUser("joueur");
      const amount = interaction.options.getInteger("montant");
      if (amount <= 0) {
        return interaction.reply({ ephemeral: true, content: "Montant invalide" });
      }
      if (commandName === "admin_credit") {
        const newBalance = await adminCredit(target.id, amount, interaction.user.id);
        return interaction.reply({
          content: `Crédité ${amount} tokens à ${target.tag}. Nouveau solde: ${newBalance}`
        });
      }
      const newBalance = await adminDebit(target.id, amount, interaction.user.id);
      return interaction.reply({
        content: `Débité ${amount} tokens à ${target.tag}. Nouveau solde: ${newBalance}`
      });
    }

    if (commandName === "challenge") {
      const opponent = interaction.options.getUser("adversaire");
      const stake = interaction.options.getInteger("mise");
      const { match, channel } = await challenge({
        guild: interaction.guild,
        challenger: interaction.user,
        opponent,
        stake
      });
      const embed = new EmbedBuilder()
        .setTitle("Nouveau défi")
        .setDescription(
          `${interaction.user} défie ${opponent} pour ${stake} tokens.\nUtilisez /accept pour accepter ici.`
        )
        .addFields(
          { name: "Match ID", value: match.matchId },
          { name: "Frais (%)", value: String(config.FEE_RATE_NUM * 100) }
        );
      await interaction.reply({ content: `Salon créé: ${channel}`, embeds: [embed] });
      await channel.send({
        content: `${interaction.user} vs ${opponent} — mise ${stake}. /accept ou /cancel`
      });
      return;
    }

    if (commandName === "accept") {
      const match = await Match.findOne({ channelId: interaction.channelId }).sort({ createdAt: -1 });
      if (!match) {
        return interaction.reply({ ephemeral: true, content: "Aucun match trouvé dans ce salon" });
      }
      const updated = await accept({ actor: interaction.user, match });
      await interaction.reply({ content: `Match accepté par ${interaction.user}. Bonne chance !` });
      await interaction.channel.send({
        content: `Match ${updated.matchId} accepté. Jouez puis utilisez /report pour déclarer le résultat.`
      });
      return;
    }

    if (commandName === "cancel") {
      const match = await Match.findOne({ channelId: interaction.channelId }).sort({ createdAt: -1 });
      if (!match) {
        return interaction.reply({ ephemeral: true, content: "Aucun match trouvé ici" });
      }
      const updated = await cancel({ actor: interaction.user, match });
      await interaction.reply({ content: `Match ${updated.matchId} annulé.` });
      return;
    }

    if (commandName === "report") {
      const match = await Match.findOne({ channelId: interaction.channelId }).sort({ createdAt: -1 });
      if (!match) {
        return interaction.reply({ ephemeral: true, content: "Aucun match trouvé ici" });
      }
      const who = interaction.options.getString("gagnant");
      const winner =
        who === "me"
          ? interaction.user
          : await interaction.client.users.fetch(
              match.challengerId === interaction.user.id ? match.opponentId : match.challengerId
            );
      await reportResult({ actor: interaction.user, match, winner });
      await interaction.reply({
        content: `Résultat déclaré: gagnant ${winner}. En attente de confirmation de l’autre joueur.`
      });
      return;
    }

    if (commandName === "confirm") {
      const ok = interaction.options.getBoolean("ok");
      const match = await Match.findOne({ channelId: interaction.channelId }).sort({ createdAt: -1 });
      if (!match) {
        return interaction.reply({ ephemeral: true, content: "Aucun match ici" });
      }
      const { settled } = await confirmResult({ actor: interaction.user, match, agree: ok });
      if (settled) {
        await interaction.reply({ content: `Match ${match.matchId} réglé. GG!` });
        await interaction.channel.send({ content: `Paiement effectué. Gagnant: <@${match.winnerId}>` });
      } else {
        await interaction.reply({ content: ok ? "Confirmation enregistrée" : "Litige ouvert. Staff contacté." });
      }
      return;
    }

    if (commandName === "leaderboard") {
      const { User } = await import("./models/User.js");
      const top = await User.find().sort({ "stats.net": -1 }).limit(10);
      const lines = top.map(
        (user, index) =>
          `#${index + 1} <@${user.discordId}> — net: ${user.stats.net} — W:${user.stats.wins}/L:${user.stats.losses}`
      );
      return interaction.reply({
        content: lines.length ? lines.join("\n") : "Aucun joueur classé pour l’instant."
      });
    }

    if (commandName === "history") {
      const matches = await Match.find({
        $or: [{ challengerId: interaction.user.id }, { opponentId: interaction.user.id }]
      })
        .sort({ createdAt: -1 })
        .limit(10);
      const lines = matches.map(
        (matchItem) =>
          `${matchItem.createdAt.toISOString()} — stake ${matchItem.stake} — ${matchItem.status} — ${
            matchItem.winnerId ? "W:" + matchItem.winnerId : ""
          }`
      );
      return interaction.reply({
        ephemeral: true,
        content: lines.length ? lines.join("\n") : "Aucun match récent."
      });
    }
  } catch (error) {
    log.error(error, "Erreur interaction");
    const message = error?.message ?? "Erreur";
    if (client.user && interaction?.reply) {
      try {
        await interaction.reply({ ephemeral: true, content: `Erreur: ${message}` });
      } catch (replyError) {
        log.error(replyError, "Erreur lors de la réponse");
      }
    }
  }
});

(async function main() {
  await connectDB(config.MONGODB_URI);
  await client.login(config.DISCORD_TOKEN);
})();
