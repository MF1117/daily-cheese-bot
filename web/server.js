require("dotenv").config();

console.log(process.env.DISCORD_CLIENT_ID);

const express = require("express");
const path = require("path");
const mongoose = require("mongoose");
const session = require("express-session");
const passport = require("passport");
const DiscordStrategy = require("passport-discord").Strategy;

const GuildConfig = require("./models/GuildConfig");
const bot = require("../bot/index");

const app = express();
const PORT = 3000;

/* ---------------- EXPRESS ---------------- */

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

app.use(express.static(path.join(__dirname, "public")));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

/* ---------------- SESSION ---------------- */

app.use(session({
  secret: process.env.SESSION_SECRET || "cheese-secret",
  resave: false,
  saveUninitialized: false
}));

app.use(passport.initialize());
app.use(passport.session());

passport.serializeUser((user, done) => done(null, user));
passport.deserializeUser((obj, done) => done(null, obj));

/* ---------------- DISCORD AUTH ---------------- */

passport.use(new DiscordStrategy(
  {
    clientID: process.env.DISCORD_CLIENT_ID,
    clientSecret: process.env.DISCORD_CLIENT_SECRET,
    callbackURL: process.env.CALLBACK_URL,
    scope: ["identify", "guilds"]
  },
  (accessToken, refreshToken, profile, done) => {
    return done(null, profile);
  }
));

/* ---------------- AUTH MIDDLEWARE ---------------- */

function checkAuth(req, res, next) {
  if (req.isAuthenticated()) return next();
  res.redirect("/");
}

// Site-wide username/password gate — must pass this BEFORE
// Discord login is even reachable.
function requireSiteLogin(req, res, next) {
  if (req.session.loggedIn) return next();
  return res.redirect("/login");
}

/* ---------------- SITE LOGIN (username/password) ---------------- */

app.get("/login", (req, res) => {
  if (req.session.loggedIn) return res.redirect("/");
  res.render("login", { error: null });
});

app.post("/login", (req, res) => {
  const { username, password } = req.body;

  if (
    username === process.env.ADMIN_USERNAME &&
    password === process.env.ADMIN_PASSWORD
  ) {
    req.session.loggedIn = true;
    return res.redirect("/");
  }

  res.render("login", { error: "Invalid username or password." });
});

app.post("/logout", (req, res) => {
  req.session.loggedIn = false;
  req.logout?.(() => {});
  res.redirect("/login");
});

// Everything below this line requires the site login first.
app.use(requireSiteLogin);

/* ---------------- HOME ---------------- */

app.get("/", (req, res) => {
  res.render("index", { user: req.user });
});

/* ---------------- DISCORD LOGIN ---------------- */

app.get("/auth/discord", passport.authenticate("discord"));

app.get("/auth/discord/callback",
  passport.authenticate("discord", { failureRedirect: "/" }),
  (req, res) => {
    // passport regenerates the session on login, which wipes the
    // site-login flag we set during username/password auth — restore it,
    // and explicitly save before redirecting so it's actually persisted.
    req.session.loggedIn = true;
    req.session.save((err) => {
      if (err) console.error("Session save error:", err);
      res.redirect("/servers");
    });
  }
);

/* ---------------- SERVERS ---------------- */

app.get("/servers", checkAuth, (req, res) => {
  res.render("servers", {
    user: req.user,
    guilds: req.user.guilds || []
  });
});

/* ---------------- DASHBOARD ---------------- */

app.get("/dashboard", checkAuth, (req, res) => {
  return res.redirect("/servers");
});

app.get("/dashboard/:guildId", checkAuth, async (req, res) => {

  const guild = req.user.guilds?.find(g => g.id === req.params.guildId);

  if (!guild) return res.redirect("/servers");

  let config = await GuildConfig.findOne({ guildId: guild.id });

  if (!config) {
    config = await GuildConfig.create({
      guildId: guild.id,
      enabled: true,
      scheduleSlots: [{ hour: 12, minute: 0, ampm: "PM" }],
      timezone: "UTC",
      legendaryChance: 200,
      channelId: ""
    });
  }

  res.render("dashboard", {
    user: req.user,
    guild,
    config
  });

});

/* ---------------- SAVE SETTINGS ---------------- */

app.post("/dashboard/:id/save", checkAuth, async (req, res) => {

  let {
    channelId,
    slots,
    timezone,
    enabled,
    legendaryChance
  } = req.body;

  legendaryChance = Number(legendaryChance || 200);

  // The form sends slots as slots[0][hour], slots[0][minute], slots[0][ampm],
  // slots[1][hour], etc. — express.urlencoded({ extended: true }) parses that
  // into req.body.slots as an array (or object keyed by index) of
  // { hour, minute, ampm } strings. Normalize + validate before saving.
  let scheduleSlots = [];

  if (slots) {
    scheduleSlots = Object.values(slots)
      .map(s => ({
        hour: Number(s.hour),
        minute: Number(s.minute),
        ampm: s.ampm === "PM" ? "PM" : "AM"
      }))
      .filter(s => Number.isFinite(s.hour) && Number.isFinite(s.minute));
  }

  // Always keep at least one valid slot so the bot has something to post on.
  if (!scheduleSlots.length) {
    scheduleSlots = [{ hour: 12, minute: 0, ampm: "PM" }];
  }

  await GuildConfig.findOneAndUpdate(
    { guildId: req.params.id },
    {
      guildId: req.params.id,
      channelId,
      scheduleSlots,
      timezone,
      enabled: !!enabled,
      legendaryChance
    },
    { upsert: true, new: true }
  );

  console.log("💾 Saved config for", req.params.id);

  res.redirect(`/dashboard/${req.params.id}?saved=1`);

});

/* ---------------- BOT CONTROL ---------------- */

app.post("/startbot/:guildId", checkAuth, async (req, res) => {

  bot.running = true;

  await GuildConfig.updateMany({}, { enabled: true });

  console.log("🟢 Bot Started");

  res.redirect(`/dashboard/${req.params.guildId}`);

});

app.post("/stopbot/:guildId", checkAuth, async (req, res) => {

  bot.running = false;

  await GuildConfig.updateMany({}, { enabled: false });

  console.log("🔴 Bot Stopped");

  res.redirect(`/dashboard/${req.params.guildId}`);

});

/* ---------------- STATS API ---------------- */

app.get("/api/stats", checkAuth, (req, res) => {

  const uptimeMs = Date.now() - bot.stats.startTime;
  const hours = Math.floor(uptimeMs / 1000 / 60 / 60);
  const minutes = Math.floor((uptimeMs / 1000 / 60) % 60);

  res.json({
    uptime: `${hours}h ${minutes}m`,
    totalPosted: bot.stats.totalPosted,
    postedToday: bot.stats.postedToday,
    lastPosted: bot.stats.lastPosted,
    lastError: bot.stats.lastError,
    lastGuild: bot.stats.lastGuild,
    history: bot.stats.history,
    running: bot.running
  });

});

/* ---------------- START ---------------- */

app.listen(PORT, () => {
  console.log(`🌐 Dashboard running on http://localhost:${PORT}`);
});