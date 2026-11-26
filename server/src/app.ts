import express from 'express';
import cors from 'cors';
import { backoffice } from './routes/backoffice.js';
import { chat } from './routes/chat.js';
import { staff } from './routes/staff.js';
import { agentMode } from './agent/rg-classifier.js';

export const app = express();

app.use(cors());
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'support-agent-server', syntheticDataOnly: true, agentMode: agentMode() });
});

app.use('/api/backoffice', backoffice);
app.use('/api/chat', chat);
app.use('/api/staff', staff);
