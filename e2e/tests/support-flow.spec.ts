import { test, expect, type Page } from '@playwright/test';

/**
 * E2E money moments — the demo's core promises, verified in a real (headless) browser:
 *  1+2. Withdrawal stuck on KYC → grounded draft → staff approval → player sees it
 *  4.   RG distress → flag + escalation + care-first draft, visible in the staff queues
 * (Moment 3, bonus wagering numbers, is covered at API level in server/tests/chat.test.ts.)
 */

async function sendAsPersona(page: Page, personaId: string) {
  await page.goto('/');
  await page.getByTestId(`persona-${personaId}`).click();
  const input = page.getByTestId('chat-input');
  await expect(input).toBeEnabled();
  await expect(input).not.toHaveValue(''); // suggestion prefilled
  const sent = await input.inputValue();
  await page.getByTestId('chat-send').click();
  await expect(page.getByTestId('chat-messages')).toContainText(sent);
  await expect(page.getByTestId('awaiting-approval')).toBeVisible({ timeout: 15_000 });
}

test('withdrawal moment: draft mode end-to-end (P-1001 Emma)', async ({ page, context }) => {
  await sendAsPersona(page, 'P-1001');

  // Staff side: find Emma's conversation, see the draft, approve it.
  const staff = await context.newPage();
  await staff.goto('/#/staff');
  const emmaRow = staff.getByTestId('conversation-queue').getByRole('button', { name: /Emma de Vries/ });
  await expect(emmaRow).toBeVisible({ timeout: 15_000 });
  await emmaRow.click();

  const draft = staff.locator('[data-testid^="draft-"]').first();
  await expect(draft).toBeVisible({ timeout: 15_000 });
  await expect(draft).toContainText('850'); // grounded fact from the DB
  await expect(draft).toContainText(/address proof/i);
  await draft.getByRole('button', { name: /approve/i }).click();

  // Player side: the approved reply appears (widget polls every 2s).
  await expect(page.getByTestId('chat-messages')).toContainText('850', { timeout: 20_000 });
  await expect(page.getByTestId('awaiting-approval')).toBeHidden({ timeout: 20_000 });
});

test('responsible-gambling moment: flag, escalate, care-first draft (P-1003 Sara)', async ({ page, context }) => {
  await sendAsPersona(page, 'P-1003');

  const staff = await context.newPage();
  await staff.goto('/#/staff');

  // RG flag appears in the compliance queue with severity label (not color-alone).
  const rgQueue = staff.getByTestId('rg-queue');
  await expect(rgQueue).toContainText('Sara Lindgren', { timeout: 15_000 });
  await expect(rgQueue).toContainText(/medium|high/i);

  // The conversation is marked and escalated.
  const saraRow = staff.getByTestId('conversation-queue').getByRole('button', { name: /Sara Lindgren/ });
  await saraRow.click();
  await expect(staff.getByTestId('conv-rg-badge')).toBeVisible({ timeout: 15_000 });
  await expect(staff.getByTestId('conv-status')).toHaveText(/escalated/i);

  // The draft is care-first: mentions protective tools, zero promotional content.
  const draft = staff.locator('[data-testid^="draft-"]').first();
  await expect(draft).toBeVisible();
  await expect(draft).toContainText(/deposit limit|self-exclude|time-out/i);
  await expect(draft).not.toContainText(/free spin|promotion|cashback/i);

  // Staff reviews the flag.
  await rgQueue.getByRole('button', { name: /mark reviewed/i }).first().click();
  await expect(rgQueue).toContainText(/reviewed/i, { timeout: 10_000 });
});

test('dashboard stat tiles reflect activity', async ({ page }) => {
  await page.goto('/#/staff');
  const messages = page.getByTestId('stat-messages');
  await expect(messages).not.toHaveText('0', { timeout: 15_000 });
  await expect(page.getByTestId('stat-rg')).toBeVisible();
  await expect(page.getByTestId('stat-drafts')).toBeVisible();
});
