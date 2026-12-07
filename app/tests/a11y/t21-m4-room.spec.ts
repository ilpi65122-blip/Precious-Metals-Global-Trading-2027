// T21 accessibility, m4 part (job file m4 "Design"): the open-discussion confirmation and the room, keyboard only,
// at 1440 × 900 and 390 × 844: every field labelled, visible focus, no sideways scroll, gaps shown with text and icon,
// the room's parts stack on a phone with jump links. SYNTHETIC DEMO. Runs on PGlite (fresh in-memory demo on port 3100).
import { test, expect, type Page } from '@playwright/test';

/** Press Tab until the focused element matches; fails if not reached (keyboard reachability). */
async function tabTo(page: Page, selector: string, max = 60) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    if (await page.evaluate((s) => !!document.activeElement && document.activeElement.matches(s), selector)) {
      await expectVisibleFocus(page);
      return;
    }
  }
  throw new Error(`could not reach ${selector} with Tab`);
}

/** The focused element shows a visible focus indicator (outline of at least 2 px, not "none"). */
async function expectVisibleFocus(page: Page) {
  const f = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement;
    const cs = getComputedStyle(el);
    return { style: cs.outlineStyle, width: parseFloat(cs.outlineWidth), tag: el.tagName };
  });
  expect(f.style, `focus outline on ${f.tag}`).not.toBe('none');
  expect(f.width).toBeGreaterThanOrEqual(2);
}

/** Every form control has an accessible name (label, aria-label or button text). */
async function expectLabelledControls(page: Page) {
  const unlabelled = await page.evaluate(() => {
    const bad: string[] = [];
    document.querySelectorAll('input:not([type=hidden]), select, textarea, button').forEach((el) => {
      const e = el as HTMLInputElement;
      const byLabel = e.labels && e.labels.length > 0 && Array.from(e.labels).some((l) => l.textContent!.trim());
      const text = (e.tagName === 'BUTTON' ? e.textContent!.trim() : '') || e.getAttribute('aria-label');
      if (!byLabel && !text) bad.push(e.outerHTML.slice(0, 80));
    });
    return bad;
  });
  expect(unlabelled).toEqual([]);
}

async function expectNoHorizontalScroll(page: Page) {
  const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: window.innerWidth }));
  expect(r.sw).toBeLessThanOrEqual(r.w + 1);
}

async function signInByKeyboard(page: Page, name: string) {
  await page.goto('/sign-in');
  await tabTo(page, `button[name=persona][value=${name}]`);
  await page.keyboard.press('Enter');
  await page.waitForURL((u) => !u.pathname.startsWith('/sign-in'));
}

async function signOutByKeyboard(page: Page) {
  await tabTo(page, 'form[action="/sign-out"] button');
  await page.keyboard.press('Enter');
  await page.waitForURL((u) => u.pathname === '/');
}

async function typeInto(page: Page, selector: string, text: string) {
  await tabTo(page, selector);
  await page.keyboard.press('Control+A');
  await page.keyboard.type(text);
}



for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`T21 m4 open discussion and room, keyboard only, at ${size.width}x${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);

    await signInByKeyboard(page, 'priya');
    await tabTo(page, 'form[action="/tower/sample"] button');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('clock')).toContainText('D1 11:30');
    await signOutByKeyboard(page);

    // Ana: review, then the confirmation page with one tick box per gap.
    await signInByKeyboard(page, 'ana');
    await tabTo(page, 'a.case-link');
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/cases\/PMGT-2027-001/);
    await expect(page.getByTestId('open-C-blocked')).toContainText('mark this comparison as reviewed first');
    await tabTo(page, 'form[action$="/comparison/review"] button');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('reviewed')).toContainText('Reviewed as S-1');
    await tabTo(page, '[data-testid=open-C]');
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/discussion\/new/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Open discussion with Velmora Metals (C)?');
    await expect(page.getByTestId('od-checked')).toHaveText('Snapshot S-1 · checked just now: current, valid, 3 gaps to acknowledge');
    await expect(page.locator('.confirm .gap-mark')).toHaveCount(3);
    await expect(page.locator('.confirm .gap-mark svg').first()).toBeVisible();
    await expect(page.locator('.confirm')).toContainText('Does NOT accept the quote, sign, order or move funds.');
    await expectLabelledControls(page);
    await expectNoHorizontalScroll(page);
    for (const f of ['freight', 'insurance', 'tax']) { await tabTo(page, `#ack-${f}`); await page.keyboard.press('Space'); await expect(page.locator(`#ack-${f}`)).toBeChecked(); }
    await tabTo(page, '[data-testid=od-submit]');
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/cases\/PMGT-2027-001\/room/);

    // The room: ribbon, boundary text, the carried gaps; post, add, note with the keyboard.
    await expect(page.getByTestId('ribbon')).toContainText('Discussion open');
    await expect(page.getByTestId('ribbon')).toContainText('Ana (A) and Cara (C)');
    await expect(page.getByTestId('room-boundary')).toContainText('no such button exists');
    await expect(page.getByTestId('agenda').locator('li')).toHaveCount(3);
    await expect(page.getByTestId('agenda')).toContainText('Freight not stated in r1 (acknowledged gap)');
    await expectLabelledControls(page);
    await expectNoHorizontalScroll(page);
    if (size.width < 861) await expect(page.locator('.room-nav')).toBeVisible(); else await expect(page.locator('.room-nav')).toBeHidden();
    await typeInto(page, '#rm-body', 'Can you confirm the assay certificate format?');
    await tabTo(page, 'form[action$="/room/messages"] button');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('thread')).toContainText('Can you confirm the assay certificate format?');
    await typeInto(page, '#ag-body', 'Assay certificate format');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('agenda').locator('li')).toHaveCount(4);
    await typeInto(page, '#nt-body', 'Check tax treatment with finance.');
    await tabTo(page, 'form[action$="/room/notes"] button');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('notes')).toContainText('Check tax treatment with finance.');
    await expectNoHorizontalScroll(page);
    await signOutByKeyboard(page);

    // Cara: reaches the room by keyboard, sees the thread and agenda, not Ana's note; resolves an item; closes.
    await signInByKeyboard(page, 'cara');
    await tabTo(page, 'a.case-link');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('ribbon')).toContainText('Ana (buyer) and Cara (you)');
    await tabTo(page, '[data-testid=room-link]');
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/room/);
    await expect(page.getByTestId('thread')).toContainText('assay certificate format');
    await expect(page.locator('body')).not.toContainText('Check tax treatment');
    await expect(page.locator('body')).not.toContainText('Quillstone');
    await expect(page.locator('body')).not.toContainText('S-1');
    await expectLabelledControls(page);
    await expectNoHorizontalScroll(page);
    await tabTo(page, '.agenda li:first-child button');
    await page.keyboard.press('Enter');
    await expect(page.locator('.agenda li.resolved')).toHaveCount(1);
    await typeInto(page, '#cl-reason', 'Terms to be agreed outside the platform.');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('room-closed')).toContainText('The room is read-only');
    await expect(page.getByTestId('ribbon')).toContainText('Closed');
    await expect(page.locator('form[action*="/room/"]')).toHaveCount(0);
    await expectNoHorizontalScroll(page);
    await signOutByKeyboard(page);

    // Ben: not selected, no winner, no price, no room.
    await signInByKeyboard(page, 'ben');
    await tabTo(page, 'a.case-link');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('ribbon')).toContainText('Not selected');
    await expect(page.locator('body')).not.toContainText('Velmora');
    expect((await page.goto('/cases/PMGT-2027-001/room'))!.status()).toBe(404);
    await page.goto('/desk');
    await signOutByKeyboard(page);

    await signInByKeyboard(page, 'priya');
    await tabTo(page, 'form[action="/tower/reset"] button');
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/tower$/);
    await expect(page.getByTestId('clock')).toContainText('Clock D0 09:00');
  });
}
