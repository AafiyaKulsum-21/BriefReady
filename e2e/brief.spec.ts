import { expect, test, type Page } from '@playwright/test'

async function buildBrief(page: Page) {
  await page.goto('/')
  await page
    .getByRole('textbox', { name: 'Paste the client’s words' })
    .fill('Build a modern website quickly for my bakery. It should look nice and help people order cakes.')
  await page.getByRole('button', { name: 'Build the brief' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Website brief')
}

/**
 * The core promise of the product: a pasted request becomes a brief, and that
 * brief can be handed to the client as a link that shows the same content.
 */
test('paste a request, build a brief, and open the client link', async ({ page }) => {
  await page.goto('/')

  await page
    .getByRole('textbox', { name: 'Paste the client’s words' })
    .fill('Build a modern website quickly for my bakery. It should look nice and help people order cakes.')
  await page.getByRole('button', { name: 'Build the brief' }).click()

  await expect(page).toHaveURL(/\/brief$/)
  const heading = page.getByRole('heading', { level: 1 })
  await expect(heading).toContainText('Website brief')

  // The brief itself, not only the loading screen.
  await expect(page.getByRole('tab', { name: /Brief/ })).toBeVisible()
  await expect(heading).toContainText('Website')

  await page.getByRole('tab', { name: /Questions/ }).click()
  await page.getByRole('button', { name: 'Create client answer link' }).click()

  // The first question the freelancer is sending, so the client page can be
  // checked against the same content rather than only a page title.
  const firstQuestion = (await page.locator('fieldset label span').first().innerText()).trim()
  expect(firstQuestion.length).toBeGreaterThan(10)

  const linkBox = page.getByRole('textbox', { name: 'Client answer link' })
  await expect(linkBox).toBeVisible()
  const link = await linkBox.inputValue()
  expect(link).toContain('/brief/answer#d=')

  await page.goto(link)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Website')
  await expect(page.getByText(firstQuestion, { exact: false }).first()).toBeVisible()
})

/**
 * The header sits in a box that scrolls sideways on a phone. A menu placed
 * inside it was clipped, so the Download button looked dead. The menu is now
 * fixed to the viewport, and this test keeps it that way.
 */
test('a cold open of /brief shows the landing page, a refresh keeps the brief', async ({ page }) => {
  await buildBrief(page)
  const heading = page.getByRole('heading', { level: 1 })
  // The draft reaches localStorage in a React effect, so wait for the save
  // before opening a second document.
  await page.waitForFunction(() => Boolean(JSON.parse(localStorage.getItem('briefready:v1') ?? 'null')?.draft))

  // A bookmark or pasted URL loads the document directly: show the first page.
  await page.goto('/brief')
  await expect(page).toHaveURL(/\/$/)
  await expect(heading).toContainText('Before you quote')

  // The draft is still there, one click away.
  await page.getByRole('link', { name: /Continue draft/ }).click()
  await expect(heading).toContainText('Website brief')

  // A refresh must not throw away the place someone was reading.
  await page.reload()
  await expect(page).toHaveURL(/\/brief$/)
  await expect(heading).toContainText('Website brief')
})

test('the download menu is usable at 360 px and gives both files', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await buildBrief(page)

  const button = page.getByRole('button', { name: 'Download' })
  await button.click()
  const pdfItem = page.getByRole('menuitem', { name: 'PDF' })
  await expect(pdfItem).toBeVisible()

  // The point the menu paints on must belong to the menu, not be clipped away.
  const topmost = await pdfItem.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
    return hit ? element.contains(hit) || hit === element : false
  })
  expect(topmost).toBe(true)

  const pdf = page.waitForEvent('download')
  await pdfItem.click()
  expect((await pdf).suggestedFilename()).toMatch(/\.pdf$/)

  await button.click()
  const markdown = page.waitForEvent('download')
  await page.getByRole('menuitem', { name: 'Markdown' }).click()
  expect((await markdown).suggestedFilename()).toMatch(/\.md$/)
})

test('the share menu opens over the header, not behind it', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await buildBrief(page)

  await page.getByRole('button', { name: /^Share/ }).click()
  const item = page.getByRole('menuitem', { name: /Share the link/ })
  await expect(item).toBeVisible()
  const reachable = await item.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
    return hit ? element.contains(hit) || hit === element : false
  })
  expect(reachable).toBe(true)
  await item.click()
  await expect(page.getByRole('dialog')).toBeVisible()
})
