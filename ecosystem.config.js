module.exports = {
  apps: [
    {
      name: "cheesebot",
      script: "web/server.js",
      // Restarts the process once a day. Cron time is in the SERVER's
      // system timezone (almost certainly UTC on a fresh VM), not your
      // dashboard's configured guild timezone — check with `date` on the
      // VM and adjust this if you want it at a specific local quiet hour.
      cron_restart: "0 4 * * *", // 4:00 AM server time, daily
      autorestart: true,
      watch: false,
      max_memory_restart: "300M"
    }
  ]
};