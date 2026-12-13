import { expect, test } from '@playwright/test'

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
