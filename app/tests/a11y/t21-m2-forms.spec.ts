// T21 accessibility, m2 part (instruction m2 "Design"): the request form and the quote form, keyboard only, at
// 1440 × 900 and 390 × 844: every field labelled, visible focus, no sideways scroll, gaps shown with text and icon.
// SYNTHETIC DEMO figures (design review 3.2). Runs on PGlite (fresh in-memory demo on port 3100).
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

for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
}

async function typeInto(page: Page, selector: string, text: string) {
  await tabTo(page, selector);
  await page.keyboard.press('Control+A');
  await page.keyboard.type(text);
}

for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`T21 m2 request form and quote form, keyboard only, at ${size.width}x${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);

    // Ana: open a case, fill the request with the keyboard, tick two suppliers, save, publish.
    await signInByKeyboard(page, 'ana');
    await tabTo(page, 'form[action="/desk/cases"] button');
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/cases\/PMGT-2027-001$/);
    await expectLabelledControls(page);
    await expectNoHorizontalScroll(page);
    if (size.width < 861) {
      // Phone: the three groups stack Lot → Delivery → Invitations.
      const tops = await page.locator('.groups3 fieldset').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
      expect(tops[0]).toBeLessThan(tops[1]); expect(tops[1]).toBeLessThan(tops[2]);
    }
    await typeInto(page, '#f-metal', 'Gold bars');
    await typeInto(page, '#f-gross', '1000.000');
    await typeInto(page, '#f-fine', '999.0');
    await typeInto(page, '#f-region', 'Region North');
    await typeInto(page, '#f-from', 'D5');
    await typeInto(page, '#f-to', 'D9');
    await typeInto(page, '#f-deadline', 'D2 17:00');
    await typeInto(page, '#f-decide', 'D4 17:00');
    await tabTo(page, 'input[name=invitees][value$="00b"]');
    await page.keyboard.press('Space');
    await tabTo(page, 'input[name=invitees][value$="00c"]');
    await page.keyboard.press('Space');
    await expect(page.locator('[data-invite-count]')).toHaveText('2');
    await tabTo(page, 'button[name=do][value=save]');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('fine-g')).toContainText('999.000');
    await expect(page.getByText('Never the invite list.')).toBeVisible();
    await tabTo(page, 'button[name=do][value=publish]');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('ribbon')).toContainText('Request issued');
    await expect(page.getByTestId('ribbon')).toContainText('D2 17:00');
    await expectLabelledControls(page);
    await expectNoHorizontalScroll(page);
    await signOutByKeyboard(page);

    // Cara: the quote form, three blanks left, keyboard only.
    await signInByKeyboard(page, 'cara');
    await tabTo(page, 'a.case-link');
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/cases\/PMGT-2027-001/);
    await expect(page.getByTestId('ribbon')).toContainText('Invited to quote');
    await expect(page.locator('body')).not.toContainText('Quillstone');
    await expectLabelledControls(page);
    await expectNoHorizontalScroll(page);
    await typeInto(page, '#q-price', '49.70');
    await tabTo(page, '#q-freight'); await tabTo(page, '#q-ins'); await tabTo(page, '#q-tax');
    await typeInto(page, '#q-valid', 'D2 12:00');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('status').filter({ hasText: '3 gaps: freight, insurance, tax' })).toBeVisible();
    await expectNoHorizontalScroll(page);
    await signOutByKeyboard(page);

    // Ana: the gap is text and icon, not colour alone.
    await signInByKeyboard(page, 'ana');
    await tabTo(page, 'a.case-link');
    await page.keyboard.press('Enter');
    const block = page.getByTestId('quote-block-C');
    await expect(block.locator('.gap-mark')).toHaveCount(3);
    await expect(block.locator('.gap-mark').first()).toContainText('GAP · not stated');
    await expect(block.locator('.gap-mark svg').first()).toBeVisible();
    await expect(page.getByTestId('ribbon')).toContainText('gaps 3');
    await expectLabelledControls(page);
    await expectNoHorizontalScroll(page);
    await signOutByKeyboard(page);

    // Priya: organizations card and sample button are labelled; reset for the next screen size.
    await signInByKeyboard(page, 'priya');
    await expect(page.getByTestId('sample-blocked')).toHaveText('Reset the demo first');
    await expectLabelledControls(page);
    await expectNoHorizontalScroll(page);
    await tabTo(page, 'form[action="/tower/reset"] button');
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/tower$/);
    await expect(page.getByTestId('clock')).toContainText('Clock D0 09:00');
  });
}
