import 'dotenv/config';
import { app } from './app.js';
import { sequelize } from './db.js';

const port = Number(process.env.PORT ?? 4000);

async function main() {
  await sequelize.authenticate();
  app.listen(port, () => {
    console.log(`support-agent server listening on http://localhost:${port}`);
  });
}

main().catch((err) => {
  console.error('Failed to start:', err);
  process.exit(1);
});
