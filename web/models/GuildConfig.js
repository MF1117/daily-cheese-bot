const mongoose = require("mongoose");

const ScheduleSlot = new mongoose.Schema({
  hour: {
    type: Number,
    default: 12
  },
  minute: {
    type: Number,
    default: 0
  },
  ampm: {
    type: String,
    default: "PM"
  }
}, { _id: false });

const GuildConfig = new mongoose.Schema({

  guildId: String,

  guildName: String,

  enabled: {
    type: Boolean,
    default: true
  },

  channelId: String,

  // New: supports multiple posting times per day.
  scheduleSlots: {
    type: [ScheduleSlot],
    default: [{ hour: 12, minute: 0, ampm: "PM" }]
  },

  // Legacy single-time fields — kept so old saved configs still
  // load correctly. No longer written to by the save route.
  hour: {
    type: Number,
    default: 12
  },

  minute: {
    type: Number,
    default: 0
  },

  ampm: {
    type: String,
    default: "PM"
  },

  timezone: {
    type: String,
    default: "UTC"
  },

  legendaryChance: {
    type: Number,
    default: 200
  }

});

module.exports =
mongoose.model(
  "GuildConfig",
  GuildConfig
);