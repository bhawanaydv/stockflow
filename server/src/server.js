import './utils/crashHandlers.js'; // keep first
import { createApp } from './app.js';
import { prisma } from './config/database.js';
import { env } from './config/env.js';

const server = createApp().listen(env.PORT, (err) => {
  if (err) {
    console.error(`Could not start server: ${err.message}`);
    process.exit(1);
  }
  console.log(`StockFlow API running on http://localhost:${env.PORT}`);
});

// Finish open requests and close database connections before exiting.
function shutdown() {
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
