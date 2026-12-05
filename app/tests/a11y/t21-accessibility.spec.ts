// T21 accessibility (design review part 5; instruction "Design"): keyboard only through sign-in, desk, case,
// organization console and control tower; visible focus; labelled fields; usable at 390 px and at 200 % zoom.
// Runs on PGlite (fresh in-memory demo on port 3100). Needs a browser once: npx playwright install chromium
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
  test(`T21 keyboard walk at ${size.width}x${size.height}`, async ({ page, request }) => {
    await page.setViewportSize(size);
    await request.post('/tower/reset').catch(() => {}); // not signed in: refused; the server starts fresh anyway

    // Public page → Sign in, keyboard only.
    await page.goto('/');
    await expect(page.getByText('SYNTHETIC DEMO').first()).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(page.locator('a.skip')).toBeFocused();
    await expectVisibleFocus(page);
    await expectNoHorizontalScroll(page);
    await tabTo(page, 'a[href="/sign-in"]');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/sign-in$/);
    await expect(page.getByText('No passwords: this is a synthetic demo.')).toBeVisible();
    await expectLabelledControls(page);
    await expectNoHorizontalScroll(page);

    // Ana: desk → open a case → case page with ribbon → cancel form is labelled.
    await signInByKeyboard(page, 'ana');
    await expect(page.getByTestId('org')).toHaveText('Ardent Vale Bullion (A)');
    await expect(page.getByTestId('no-cases')).toBeVisible();
    await expectLabelledControls(page);
    await tabTo(page, 'form[action="/desk/cases"] button');
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/cases\/PMGT-2027-001$/);
    await expect(page.getByTestId('ribbon')).toContainText('Draft');
    await expect(page.getByTestId('ribbon')).toContainText('v1');
    await expectLabelledControls(page);
    await expectNoHorizontalScroll(page);
    await tabTo(page, '#cancel-reason');
    await tabTo(page, 'a[href="/desk"]');
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/desk$/);
    if (size.width < 641) {
      // Phone: the table is one card per row, same field order, header row hidden visually.
      const display = await page.locator('table.data tr').first().evaluate((el) => getComputedStyle(el).display);
      expect(display).toBe('block');
    }
    await expectNoHorizontalScroll(page);
    await signOutByKeyboard(page);

    // Bea: organization console, revoke Ben with a reason (keyboard only).
    await signInByKeyboard(page, 'bea');
    await tabTo(page, 'a[href="/org"]');
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/org$/);
    await expectLabelledControls(page);
    await expectNoHorizontalScroll(page);
    await tabTo(page, 'input[id^="reason-00000000-0000-4000-8000-000000000202"]');
    await page.keyboard.type('Synthetic test: left the organization');
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/org\?done=1$/);
    await expect(page.getByRole('status').filter({ hasText: 'Membership revoked.' })).toBeVisible();
    await signOutByKeyboard(page);

    // Ben: access ended.
    await page.goto('/sign-in');
    await tabTo(page, 'button[name=persona][value=ben]');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('ended')).toHaveText('Your access has ended.');

    // Priya: control tower, move the clock with the keyboard.
    await signInByKeyboard(page, 'priya');
    await expect(page).toHaveURL(/\/tower$/);
    await expect(page.getByText('No prices, terms, notes or messages here.')).toBeVisible();
    await expectLabelledControls(page);
    await expectNoHorizontalScroll(page);
    await tabTo(page, '#hours');
    await tabTo(page, 'form[action="/tower/clock"] button');
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/tower$/);
    await expect(page.getByTestId('clock')).toContainText('Clock D1 09:00');
    // Reset so the next screen size starts from the seed.
    await tabTo(page, 'form[action="/tower/reset"] button');
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/tower$/);
    await expect(page.getByTestId('clock')).toContainText('Clock D0 09:00');
  });
}

test('T21 zoom 200 % (1440 px wide at 200 % = 720 CSS px): no horizontal scroll, text readable', async ({ page }) => {
  await page.setViewportSize({ width: 720, height: 450 });
  for (const path of ['/', '/sign-in']) {
    await page.goto(path);
    await expectNoHorizontalScroll(page);
  }
  await signInByKeyboard(page, 'ana');
  await expectNoHorizontalScroll(page);
});
