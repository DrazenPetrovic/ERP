// pm2 konfiguracija za OKVIR (produkcija).
// Pokretanje iz foldera projekta:  pm2 start ecosystem.config.cjs
// Tajne NISU ovdje – čitaju se iz .env i .env_esir u ovom folderu.
module.exports = {
  apps: [
    {
      name: "extramobil",
      script: "server.mjs",
      cwd: __dirname, // .env i .env_esir se traže u radnom folderu
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      max_memory_restart: "400M",
      env: {
        NODE_ENV: "production",
      },
    },
  ],
};
