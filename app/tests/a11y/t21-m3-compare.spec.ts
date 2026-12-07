// T21 accessibility, m3 part (job file m3 "Design"): the comparison and the correction form, keyboard only, at
// 1440 × 900 and 390 × 844: every field labelled, visible focus, no sideways scroll, gaps shown with text and icon,
// the comparison columns stack on a phone. SYNTHETIC DEMO figures. Runs on PGlite (fresh in-memory demo on port 3100).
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
  test(`T21 m3 comparison and correction form, keyboard only, at ${size.width}x${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);

    // Priya loads the sample story (B r2 complete, C r1 with three gaps).
    await signInByKeyboard(page, 'priya');
    await tabTo(page, 'form[action="/tower/sample"] button');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('clock')).toContainText('D1 11:30');
    await signOutByKeyboard(page);

    // Ana: the comparison. Gaps are text and icon; no total for C; columns stack on a phone.
    await signInByKeyboard(page, 'ana');
    await tabTo(page, 'a.case-link');
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/cases\/PMGT-2027-001/);
    const colB = page.getByTestId('compare-B'); const colC = page.getByTestId('compare-C');
    await expect(colB).toContainText('49,870.20');
    await expect(colC).toContainText('cannot total (3 gaps)');
    await expect(colC.locator('.gap-mark')).toHaveCount(3);
    await expect(colC.locator('.gap-mark').first()).toContainText('GAP · not stated');
    await expect(colC.locator('.gap-mark svg').first()).toBeVisible();
    await expect(page.getByTestId('reviewed')).toHaveText('Not reviewed yet.');
    await expectLabelledControls(page);
    await expectNoHorizontalScroll(page);
    const boxes = await page.locator('.cmp-col').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { top: r.top, left: r.left }; }));
    if (size.width < 861) expect(boxes[1].top).toBeGreaterThan(boxes[0].top);
    else { expect(boxes[1].left).toBeGreaterThan(boxes[0].left); expect(Math.abs(boxes[1].top - boxes[0].top)).toBeLessThan(2); }

    // Mark as reviewed with the keyboard.
    await tabTo(page, 'form[action$="/comparison/review"] button');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('reviewed')).toContainText('Reviewed as S-1 at D1 11:30 · current');

    // Return C for correction: the reason field has a label and is reached with Tab.
    await typeInto(page, '#corr-C', 'Please state freight, insurance and tax status.');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('ribbon')).toContainText('Correction requested');
    await expect(page.getByTestId('ribbon')).toContainText('Cara (C)');
    await expect(page.getByTestId('ribbon')).toContainText('gaps 3');
    await expect(page.locator('#corr-C')).toHaveCount(0);
    await expectLabelledControls(page);
    await expectNoHorizontalScroll(page);
    await signOutByKeyboard(page);

    // Cara: sees the reason, answers with the keyboard.
    await signInByKeyboard(page, 'cara');
    await tabTo(page, 'a.case-link');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('ribbon')).toContainText('Cara (you)');
    await expect(page.getByTestId('correction-reason')).toContainText('Please state freight, insurance and tax status.');
    await expect(page.locator('body')).not.toContainText('Quillstone');
    await expect(page.locator('.cmp-col')).toHaveCount(0);
    await expectLabelledControls(page);
    await expectNoHorizontalScroll(page);
    await typeInto(page, '#q-freight', '140.00');
    await tabTo(page, '#q-ins'); await page.locator('#q-ins').selectOption('in freight');
    await tabTo(page, '#q-tax'); await page.locator('#q-tax').selectOption('excluded');
    await typeInto(page, '#q-valid', 'D3 17:00');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('correction-reason')).toHaveCount(0);
    await expectNoHorizontalScroll(page);
    await signOutByKeyboard(page);

    // Ana: revised quote under review, C can be totalled, the earlier review is out of date.
    await signInByKeyboard(page, 'ana');
    await tabTo(page, 'a.case-link');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('ribbon')).toContainText('Revised quote under review');
    await expect(page.getByTestId('ribbon')).toContainText('gaps 0');
    await expect(page.getByTestId('compare-C')).toContainText('49,790.30');
    await expect(page.getByTestId('compare-C').locator('.gap-mark')).toHaveCount(0);
    await expect(page.getByTestId('reviewed')).toContainText('A quote changed since you reviewed it');
    await expect(page.getByTestId('reviewed')).toHaveAttribute('role', 'status');
    await expectLabelledControls(page);
    await expectNoHorizontalScroll(page);
    await signOutByKeyboard(page);

    // Reset for the next screen size.
    await signInByKeyboard(page, 'priya');
    await tabTo(page, 'form[action="/tower/reset"] button');
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/tower$/);
    await expect(page.getByTestId('clock')).toContainText('Clock D0 09:00');
  });
}
