// T21 accessibility, m5 part: the JARVIS panel (ask, cited lines, draft with approve), the desk queue and the tower's
// pause switch, keyboard only, at 1440 × 900 and 390 × 844. SYNTHETIC DEMO. The test server runs the worker's loop.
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
  test(`T21 m5 JARVIS panel, keyboard only, at ${size.width}x${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);

    await signInByKeyboard(page, 'priya');
    await tabTo(page, 'form[action="/tower/reset"] button');
    await Promise.all([page.waitForNavigation(), page.keyboard.press('Enter')]);
    await expect(page.getByTestId('clock')).toContainText('D0 09:00');
    await tabTo(page, 'form[action="/tower/sample"] button');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('clock')).toContainText('D1 11:30');
    await expect(page.getByTestId('jv-health')).toContainText('events behind');
    await expectLabelledControls(page);
    await expectNoHorizontalScroll(page);
    await signOutByKeyboard(page);

    // Ana: review, ask, read the cited lines, edit and approve the draft: all with the keyboard.
    await signInByKeyboard(page, 'ana');
    await expect(page.getByTestId('jv-queue')).toContainText('for you');
    await tabTo(page, 'a.case-link');
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/cases\/PMGT-2027-001/);
    await expect(page.getByTestId('jv-banner')).toHaveText('SYNTHETIC DEMO · SIMULATED JARVIS · rule-based · not advice');
    await expect(page.getByTestId('jv-ask-blocked')).toContainText('mark the comparison as reviewed first');
    await tabTo(page, 'form[action$="/comparison/review"] button');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('reviewed')).toContainText('Reviewed as S-1');
    await tabTo(page, '[data-testid=jv-ask]');
    await Promise.all([page.waitForNavigation(), page.keyboard.press('Enter')]);
    await expect(page.getByTestId('jv-ask')).toHaveCount(0);
    await expect(async () => {
      await page.reload();
      await expect(page.locator('[data-testid=jv-task][data-kind=comparison_explanation] .jv-lines li')).toHaveCount(6);
    }).toPass({ timeout: 15_000 });
    const ex = page.locator('[data-testid=jv-task][data-kind=comparison_explanation]');
    await expect(ex).toContainText("C left freight, insurance and tax status blank: 3 gaps.");
    await expect(ex.locator('.jv-lines li').first().locator('.chip.cite')).toHaveCount(2);
    await expect(page.locator('[data-testid=jv-draft][data-status=pending]')).toHaveCount(1);
    await expectLabelledControls(page);
    await expectNoHorizontalScroll(page);
    await typeInto(page, '[data-testid=jv-draft] textarea', 'Please state freight, insurance and tax status. Thank you.');
    await tabTo(page, '[data-testid=jv-draft] button[type=submit]:not(.ghost)');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('ribbon')).toContainText('Correction requested');
    await expect(page.locator('[data-testid=jv-draft][data-status=approved]')).toContainText('Please state freight, insurance and tax status. Thank you.');
    await expectNoHorizontalScroll(page);
    await signOutByKeyboard(page);

    // Cara: the preview on the desk and her own completeness check; no draft, no explanation.
    await signInByKeyboard(page, 'cara');
    await expect(page.getByTestId('previews')).toContainText('Please state freight, insurance and tax status. Thank you.');
    await tabTo(page, 'a.case-link');
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-testid=jv-task]')).toHaveCount(1);
    await expect(page.locator('[data-testid=jv-task]')).toHaveAttribute('data-kind', 'completeness_check');
    await expect(page.locator('[data-testid=jv-draft]')).toHaveCount(0);
    await expectLabelledControls(page);
    await expectNoHorizontalScroll(page);
    await signOutByKeyboard(page);

    // Priya: pause and resume with the keyboard.
    await signInByKeyboard(page, 'priya');
    await tabTo(page, 'form[action="/tower/jarvis"] button');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('jv-health')).toContainText('paused by the operator');
    await tabTo(page, 'form[action="/tower/jarvis"] button');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('jv-health')).not.toContainText('paused');
  });
}
