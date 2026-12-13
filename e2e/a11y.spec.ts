import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

async function expectNoViolations(page: Page, name: string) {
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze()
  const summary = results.violations.map((violation) => ({
    id: violation.id,
    impact: violation.impact,
    help: violation.help,
    nodes: violation.nodes.slice(0, 8).map((node) => ({
      target: node.target.join(' '),
      colors: node.any.map((check) => check.data && { fg: check.data.fgColor, bg: check.data.bgColor, ratio: check.data.contrastRatio }),
    })),
  }))
  expect(summary, `${name}: ${JSON.stringify(summary, null, 2)}`).toEqual([])
}

async function buildBrief(page: Page) {
  await page.goto('/')
  await page
    .getByRole('textbox', { name: 'Paste the client’s words' })
    .fill('Build a modern website quickly for my bakery. It should look nice and help people order cakes.')
  await page.getByRole('button', { name: 'Build the brief' }).click()
  await expect(page).toHaveURL(/\/brief$/)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Website')
}

test('home page has no WCAG A/AA violations', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expectNoViolations(page, 'home')
})

test('brief page has no WCAG A/AA violations', async ({ page }) => {
  await buildBrief(page)
  await expectNoViolations(page, 'brief')
})

test('privacy page has no WCAG A/AA violations', async ({ page }) => {
  await page.goto('/privacy')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Your client’s words')
  await expectNoViolations(page, 'privacy')
})

test('client answer page has no WCAG A/AA violations', async ({ page }) => {
  await buildBrief(page)
  await page.getByRole('tab', { name: /Questions/ }).click()
  await page.getByRole('button', { name: 'Create client answer link' }).click()
  const link = await page.getByRole('textbox', { name: 'Client answer link' }).inputValue()
  await page.goto(link)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expectNoViolations(page, 'client answer')
})

test('360px: no sideways scroll and no small primary buttons', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(1)

  const small = await page.evaluate(() =>
    [...document.querySelectorAll('button, a[href], summary, select, label:has(> input[type="checkbox"])')]
      // Inline links inside a sentence are exempt (WCAG 2.5.8).
      .filter((element) => element.tagName !== 'A' || getComputedStyle(element).display !== 'inline')
      .map((element) => {
        const rect = element.getBoundingClientRect()
        return { label: (element.textContent ?? element.getAttribute('aria-label') ?? '').trim().slice(0, 40), width: Math.round(rect.width), height: Math.round(rect.height) }
      })
      .filter((item) => item.width > 0 && (item.width < 44 || item.height < 44)),
  )
  expect(small, JSON.stringify(small, null, 2)).toEqual([])
})

test('360px: brief page fits and its tabs remain usable', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await buildBrief(page)

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(1)

  await page.getByRole('tab', { name: /Questions/ }).click()
  await expect(page.getByRole('button', { name: 'Create client answer link' })).toBeVisible()
})

test('share dialog closes with Escape and returns focus', async ({ page }) => {
  await buildBrief(page)
  await page.getByRole('tab', { name: /Questions/ }).click()
  const opener = page.getByRole('button', { name: 'Create client answer link' })
  await opener.click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(opener).toBeFocused()
})
