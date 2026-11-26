/**
 * Mock back-office REST API over the synthetic world.
 * Thin HTTP layer over services/backoffice-service.ts (shared with the agent's tools).
 * In a real deployment this layer is replaced by the operator's actual platform API.
 */
import { Router } from 'express';
import * as svc from '../services/backoffice-service.js';

export const backoffice = Router();

// GET /api/backoffice/players?search=emma
backoffice.get('/players', async (req, res) => {
  res.json(await svc.searchPlayers(String(req.query.search ?? '').trim()));
});

// GET /api/backoffice/players/P-1001
backoffice.get('/players/:id', async (req, res) => {
  const player = await svc.findPlayer(req.params.id);
  if (!player) return res.status(404).json({ error: 'player_not_found' });
  res.json(player);
});

// GET /api/backoffice/players/P-1001/withdrawals
backoffice.get('/players/:id/withdrawals', async (req, res) => {
  const player = await svc.findPlayer(req.params.id);
  if (!player) return res.status(404).json({ error: 'player_not_found' });
  res.json(await svc.getWithdrawals(player.id));
});

// GET /api/backoffice/players/P-1001/kyc
backoffice.get('/players/:id/kyc', async (req, res) => {
  const player = await svc.findPlayer(req.params.id);
  if (!player) return res.status(404).json({ error: 'player_not_found' });
  res.json(await svc.getKyc(player.id));
});

// GET /api/backoffice/players/P-1001/bonuses
backoffice.get('/players/:id/bonuses', async (req, res) => {
  const player = await svc.findPlayer(req.params.id);
  if (!player) return res.status(404).json({ error: 'player_not_found' });
  res.json(await svc.getBonuses(player.id));
});

// GET /api/backoffice/players/P-1001/activity?days=14
backoffice.get('/players/:id/activity', async (req, res) => {
  const player = await svc.findPlayer(req.params.id);
  if (!player) return res.status(404).json({ error: 'player_not_found' });
  res.json(await svc.getActivity(player.id, Number(req.query.days ?? 14)));
});

// GET /api/backoffice/rg-flags — the responsible-gambling queue
backoffice.get('/rg-flags', async (_req, res) => {
  res.json(await svc.listRgFlags());
});
