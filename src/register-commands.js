import { REST, Routes, SlashCommandBuilder } from "discord.js";
import { config } from "./config.js";

const commands = [
  new SlashCommandBuilder().setName("balance").setDescription("Affiche ton solde de tokens"),
  new SlashCommandBuilder()
    .setName("challenge")
    .setDescription("Défier un joueur avec une mise")
    .addUserOption((option) =>
      option.setName("adversaire").setDescription("Joueur à défier").setRequired(true)
    )
    .addIntegerOption((option) =>
      option.setName("mise").setDescription("Tokens misés").setMinValue(1).setRequired(true)
    ),
  new SlashCommandBuilder().setName("accept").setDescription("Accepter le match dans ce salon"),
  new SlashCommandBuilder().setName("cancel").setDescription("Annuler le match dans ce salon"),
  new SlashCommandBuilder()
    .setName("report")
    .setDescription("Reporter le résultat")
    .addStringOption((option) =>
      option
        .setName("gagnant")
        .setDescription("me/opponent")
        .setRequired(true)
        .addChoices({ name: "Moi", value: "me" }, { name: "Adversaire", value: "opponent" })
    ),
  new SlashCommandBuilder()
    .setName("confirm")
    .setDescription("Confirmer le résultat")
    .addBooleanOption((option) => option.setName("ok").setDescription("Confirmez-vous ?").setRequired(true)),
  new SlashCommandBuilder().setName("leaderboard").setDescription("Classement (net de gains)"),
  new SlashCommandBuilder().setName("history").setDescription("Historique des matchs"),
  new SlashCommandBuilder()
    .setName("admin_credit")
    .setDescription("[Admin] Créditer des tokens")
    .addUserOption((option) => option.setName("joueur").setDescription("Joueur").setRequired(true))
    .addIntegerOption((option) => option.setName("montant").setDescription("Montant").setRequired(true)),
  new SlashCommandBuilder()
    .setName("admin_debit")
    .setDescription("[Admin] Débiter des tokens")
    .addUserOption((option) => option.setName("joueur").setDescription("Joueur").setRequired(true))
    .addIntegerOption((option) => option.setName("montant").setDescription("Montant").setRequired(true))
].map((command) => command.toJSON());

const rest = new REST({ version: "10" }).setToken(config.DISCORD_TOKEN);
const route = config.GUILD_ID
  ? Routes.applicationGuildCommands(config.DISCORD_CLIENT_ID, config.GUILD_ID)
  : Routes.applicationCommands(config.DISCORD_CLIENT_ID);

try {
  await rest.put(route, { body: commands });
  console.log("Slash commands registered");
} catch (error) {
  console.error(error);
}
