/** CLI: `npm run seed` — resets the synthetic world in the configured database. */
import { sequelize } from './db.js';
import { seedWorld } from './seed-data.js';

const counts = await seedWorld();
console.log('Seeded synthetic casino world:', counts);
await sequelize.close();
