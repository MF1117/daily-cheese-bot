require("dotenv").config();

const {
  Client,
  GatewayIntentBits,
  SlashCommandBuilder,
  REST,
  Routes
} = require("discord.js");

const mongoose = require("mongoose");
const axios = require("axios");
const cron = require("node-cron");

const GuildConfig = require("../web/models/GuildConfig");


/* ---------------- CLIENT ---------------- */

const client = new Client({
  intents: [GatewayIntentBits.Guilds]
});

module.exports.running = true;


/* ---------------- STATS ---------------- */

const stats = {
  startTime: Date.now(),
  totalPosted: 0,
  postedToday: 0,
  lastPosted: null,
  lastError: null,
  lastGuild: null,
  history: []   // last 10 posts, newest first
};

module.exports.stats = stats;


/* ---------------- CHEESE MESSAGES ---------------- */

const cheeseMessages = [
  "🧀 Cheese has arrived.",
  "🧀 Stay cheesy.",
  "🧀 Brie yourself.",
  "🧀 Dairy delivery incoming.",
  "🧀 Cheddar late than never.",
  "🧀 Life is gouda.",
  "🧀 The cheese gods have spoken.",
  "🧀 Fresh cheese just dropped.",
  "🧀 You feta believe it.",
  "🧀 Say cheese.",
  "🧀 Aged to perfection.",
  "🧀 This one slaps.",
  "🧀 No whey. Just cheese.",
  "🧀 Peak dairy content.",
  "🧀 Another day, another wheel.",
  "🧀 Blessed by the cheese gods.",
  "🧀 Your daily dose of dairy.",
  "🧀 Camembert the last time cheese was this good.",
  "🧀 Gouda morning.",
  "🧀 Honestly? Magnificent.",
  "🧀 This is what we live for.",
  "🧀 Cheese o'clock.",
  "🧀 Smell that? That's victory.",
  "🧀 The council has deliberated. It's cheese.",
  "🧀 Fontina of this bot yet?",
  "🧀 Havarti good time.",
  "🧀 Edam it, that's good cheese.",
  "🧀 Muenster of a drop.",
  "🧀 Provolone ranger rides again.",
  "🧀 Ricotta be kidding me, that's beautiful.",
  "🧀 Gruyere greatness.",
  "🧀 Wheely wheely good.",
  "🧀 Do not adjust your screen. That is cheese.",
  "🧀 Serving looks and lactose.",
  "🧀 We don't deserve cheese but here we are."
];

const legendaryMessages = [
  "🌟 LEGENDARY CHEESE FOUND",
  "🌟 ULTRA RARE CHEESE EVENT",
  "🌟 THE CHEESE GODS ARE PLEASED",
  "🌟 GOLDEN CHEDDAR ACTIVATED",
  "🌟 THE PROPHECY HAS BEEN FULFILLED",
  "🌟 A ONCE IN A LIFETIME WHEEL",
  "🌟 THE VAULT HAS BEEN OPENED",
  "🌟 MAXIMUM DAIRY ACHIEVED",
  "🌟 THIS CHEESE CANNOT BE EXPLAINED BY SCIENCE",
  "🌟 THE ANCIENTS HAVE SENT THEIR FINEST",
  "🌟 BOW DOWN TO THE CHEESE OVERLORD",
  "🌟 GOUDA ALMIGHTY",
  "🌟 THE RAREST CHEESE IN THE KNOWN UNIVERSE",
  "🌟 CHEESE LEVEL: TRANSCENDENT",
  "🌟 THE WHEEL TURNS. THE CHEESE ARRIVES.",
  "🌟 ALL SHALL KNEEL BEFORE THIS BRIE",
  "🌟 HISTORIANS WILL WRITE ABOUT THIS DROP",
  "🌟 THIS IS NOT A DRILL. REPEAT. THIS IS NOT A DRILL.",
  "🌟 THE CHEESE HAS CHOSEN YOU",
  "🌟 CELESTIAL CHEDDAR DETECTED"
];


/* ---------------- HELPERS ---------------- */

function random(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

const recentImageIds = [];
const MAX_HISTORY = 40;


/* ---------------- IMAGE ---------------- */

async function getImage() {

  const searches = [
    "cheddar cheese food",
    "brie cheese food",
    "gouda cheese food",
    "swiss cheese food",
    "parmesan cheese food",
    "mozzarella cheese food",
    "camembert cheese food",
    "goat cheese food",
    "cheese platter food",
    "artisan cheese board food",
    "cheese wheel food",
    "cheese slice food",
    "melted cheese food",
    "cheese sandwich food",
    "blue cheese food",
    "ricotta cheese food",
    "feta cheese food",
    "gruyere cheese food",
    "manchego cheese food",
    "raclette cheese food",
    "cheese fondue food",
    "cheese tasting food",
    "cheese shop food",
    "aged cheese food",
    "fresh cheese food"
  ];

  const query = searches[Math.floor(Math.random() * searches.length)];

  try {

    const res = await axios.get("https://api.pexels.com/v1/search", {
      params: {
        query,
        orientation: "landscape",
        per_page: 30,
        page: 1
      },
      headers: {
        Authorization: process.env.PEXELS_KEY
      }
    });

    const photos = res.data.photos;

    if (!photos || !photos.length) {
      throw new Error("No photos returned");
    }

    // Prefer photos whose alt text actually mentions cheese
    const cheesePhotos = photos.filter(p =>
      p.alt && p.alt.toLowerCase().includes("cheese")
    );

    const pool = cheesePhotos.length ? cheesePhotos : photos;

    // Pick the first photo we haven't used recently
    const photo =
      pool.find(p => !recentImageIds.includes(p.id)) || pool[0];

    recentImageIds.push(photo.id);
    if (recentImageIds.length > MAX_HISTORY) recentImageIds.shift();

    return photo.src.large2x;

  } catch (err) {

    console.log("❌ Pexels Error:", err.message);
    stats.lastError = `Pexels Error: ${err.message}`;

    // Fallback image
    return "https://images.unsplash.com/photo-1552767059-ce182ead6c1b";

  }

}


/* ---------------- POST CHEESE ---------------- */

async function postCheese(guildId, forceLegendary = false) {

  console.log("🧀 POST CHEESE CALLED:", guildId, new Date().toISOString());

  const config = await GuildConfig.findOne({ guildId });

  console.log("CONFIG:", config);

  if (!config) {
    console.log("❌ No config found");
    stats.lastError = "No config found";
    return;
  }

  if (!config.enabled) {
    console.log("❌ Posting disabled");
    return;
  }

  const guild = client.guilds.cache.get(guildId);

  if (!guild) {
    console.log("❌ Guild not found");
    stats.lastError = "Guild not found";
    return;
  }

  const channel = await client.channels.fetch(config.channelId).catch(() => null);

  if (!channel) {
    console.log("❌ Channel not found");
    stats.lastError = "Channel not found";
    return;
  }

  const legendaryChance = config.legendaryChance || 200;
  const legendary = forceLegendary || Math.floor(Math.random() * legendaryChance) === 1;

  let media;

  try {
    media = await getImage();
  } catch (err) {
    stats.lastError = `Image fetch failed: ${err.message}`;
    return;
  }

  const randomMessage = legendary
    ? random(legendaryMessages)
    : random(cheeseMessages);

  console.log("🧀 Sending cheese...");
  console.log("Guild:", guild.name);
  console.log("Channel:", channel.name);
  console.log("Legendary:", legendary);
  console.log("Media:", media);

  try {

    await channel.send({
      content: randomMessage,
      embeds: [
        {
          color: legendary ? 0xFFD700 : 0xFFE066,
          title: legendary ? "🌟 Legendary Cheese" : "🧀 Daily Cheese",
          image: { url: media },
          footer: { text: "Image Cheese" },
          timestamp: new Date()
        }
      ]
    });

    // Update stats
    stats.totalPosted++;
    stats.postedToday++;
    stats.lastPosted = new Date().toISOString();
    stats.lastGuild = guild.name;
    stats.lastError = null;

    // Add to history log (newest first, keep last 10)
    stats.history.unshift({
      emoji: legendary ? "🌟" : "🧀",
      name: legendary ? "Legendary Cheese" : "Daily Cheese",
      legendary: legendary,
      timestamp: new Date().toISOString()
    });
    if (stats.history.length > 10) stats.history.pop();

    console.log(`🧀 Posted cheese in ${guild.name}`);

  } catch (err) {

    console.log("❌ Failed to send message:", err.message);
    stats.lastError = `Send failed: ${err.message}`;

  }

}


/* ---------------- READY ---------------- */

client.once("clientReady", async () => {

  console.log(`🧀 Logged in as ${client.user.tag}`);

  const commands = [
    new SlashCommandBuilder()
      .setName("cheese")
      .setDescription("Post cheese now"),
    new SlashCommandBuilder()
      .setName("legendary")
      .setDescription("Force a legendary cheese drop"),
    new SlashCommandBuilder()
      .setName("startbot")
      .setDescription("Start the cheese bot"),
    new SlashCommandBuilder()
      .setName("stopbot")
      .setDescription("Stop the cheese bot")
  ];

  const rest = new REST({ version: "10" }).setToken(process.env.TOKEN);

  try {

    await rest.put(
      Routes.applicationCommands(process.env.DISCORD_CLIENT_ID),
      { body: commands }
    );

    console.log("✅ Commands Registered");

  } catch (err) {

    console.log(err);

  }

});


/* ---------------- COMMANDS ---------------- */

client.on("interactionCreate", async (interaction) => {

  if (!interaction.isChatInputCommand()) return;

  try {

    if (interaction.commandName === "cheese") {

      await interaction.reply({
        content: "🧀 Posting cheese...",
        flags: 64
      });

      await postCheese(interaction.guildId);

    }

    else if (interaction.commandName === "legendary") {

      await interaction.reply({
        content: "🌟 Posting legendary cheese...",
        ephemeral: true
      });

      await postCheese(interaction.guildId, true);

    }

    else if (interaction.commandName === "startbot") {

      module.exports.running = true;

      await interaction.reply({
        content: "🟢 Cheese bot started",
        ephemeral: true
      });

    }

    else if (interaction.commandName === "stopbot") {

      module.exports.running = false;

      await interaction.reply({
        content: "🔴 Cheese bot stopped",
        ephemeral: true
      });

    }

  } catch (err) {

    console.log(err);
    stats.lastError = err.message;

    if (!interaction.replied) {
      await interaction.reply({
        content: "❌ Something went wrong",
        ephemeral: true
      }).catch(() => {});
    }

  }

});


/* ---------------- SCHEDULER ---------------- */

let lastPosted = {};

cron.schedule("* * * * *", async () => {

  if (!module.exports.running) return;

  const configs = await GuildConfig.find({ enabled: true });

  const now = new Date();

  for (const config of configs) {

    // Use the guild's configured timezone so the time fires correctly
    // regardless of what timezone the server is running in
    const timezone = config.timezone || "UTC";

    let nowInTz;
    try {
      nowInTz = new Date(
        now.toLocaleString("en-US", { timeZone: timezone })
      );
    } catch (err) {
      // If the timezone string is invalid, fall back to server local time
      console.log(`⚠️ Invalid timezone "${timezone}" for guild ${config.guildId}, falling back to local time`);
      nowInTz = now;
    }

    const currentMinute = `${nowInTz.getFullYear()}-${nowInTz.getMonth()}-${nowInTz.getDate()}-${nowInTz.getHours()}-${nowInTz.getMinutes()}`;

    // Support multiple posting times per day. Falls back to the old
    // single hour/minute/ampm fields for any config that predates the
    // multi-slot feature and hasn't been re-saved yet.
    const slots = (config.scheduleSlots && config.scheduleSlots.length)
      ? config.scheduleSlots
      : [{ hour: config.hour, minute: config.minute, ampm: config.ampm }];

    for (const slot of slots) {

      let hour = Number(slot.hour) % 12;
      if (slot.ampm === "PM") hour += 12;

      const minute = Number(slot.minute);

      if (!Number.isFinite(hour) || !Number.isFinite(minute)) continue;

      if (
        nowInTz.getHours() === hour &&
        nowInTz.getMinutes() === minute
      ) {

        const key = `${config.guildId}-${hour}-${minute}`;

        if (lastPosted[key] === currentMinute) continue;

        lastPosted[key] = currentMinute;

        console.log(`🧀 Scheduled cheese for ${config.guildName} (${timezone}) at ${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`);

        await postCheese(config.guildId);

      }

    }

  }

});

// Reset postedToday at midnight server time
cron.schedule("0 0 * * *", () => {
  stats.postedToday = 0;
  console.log("🕛 Reset daily cheese count");
});


/* ---------------- START ---------------- */

async function start() {

  try {

    await mongoose.connect(process.env.MONGO_URI, {
      serverSelectionTimeoutMS: 30000,
      connectTimeoutMS: 30000
    });

    console.log("🟢 Mongo Connected");

    await client.login(process.env.TOKEN);

    console.log("🧀 Bot Online");

  } catch (err) {

    console.log("❌ Startup Error");
    console.log(err);

  }

}

start();