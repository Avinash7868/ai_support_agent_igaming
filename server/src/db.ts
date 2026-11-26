import { Sequelize } from 'sequelize';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import 'dotenv/config';

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(here, '..', 'data');

function build(): Sequelize {
  const url = process.env.DATABASE_URL;
  if (url) {
    // 'sqlite::memory:' / 'sqlite:path' are not valid WHATWG URLs — build the
    // sqlite config explicitly instead of letting Sequelize parse the string.
    if (url.startsWith('sqlite:')) {
      const storage = url.slice('sqlite:'.length) || ':memory:';
      return new Sequelize({ dialect: 'sqlite', storage, logging: false });
    }
    return new Sequelize(url, { logging: false });
  }
  mkdirSync(dataDir, { recursive: true });
  return new Sequelize({
    dialect: 'sqlite',
    storage: path.join(dataDir, 'dev.sqlite'),
    logging: false,
  });
}

export const sequelize = build();
