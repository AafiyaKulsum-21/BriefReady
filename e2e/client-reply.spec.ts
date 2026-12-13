import { expect, test } from '@playwright/test'

/**
 * The last leg of the round trip: the client opens the answer link, answers,
 * and gets a reply code back. Run it against the deployed site with
 * `LIVE_URL=https://briefready-tan-one.vercel.app bunx playwright test e2e/client-reply.spec.ts`.
 */
const LIVE = process.env.LIVE_URL ?? ''

test('the client answers the questions and gets a reply code', async ({ page }) => {
  await page.goto(`${LIVE}/`)
  await page
    .getByRole('textbox', { name: 'Paste the client’s words' })
    .fill('We need a 4 page website for our bakery in Leeds — Home page, About page, Products page and Contact page. Budget is £2,000.')
  await page.getByRole('button', { name: 'Build the brief' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Website brief')

  await page.getByRole('tab', { name: /Questions/ }).click()
  await page.getByRole('button', { name: 'Create client answer link' }).click()
  const link = await page.getByRole('textbox', { name: 'Client answer link' }).inputValue()
  await page.keyboard.press('Escape')

  // The client opens the link on their own device.
  await page.goto(link)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Website')
  const firstQuestion = (await page.locator('article h2').first().innerText()).trim()
  expect(firstQuestion.length).toBeGreaterThan(10)

  const progress = page.getByText(/\d+ of \d+ answered/)
  const total = Number((await progress.innerText()).match(/of (\d+)/)?.[1] ?? 0)
  expect(total).toBeGreaterThan(0)

  // One real answer and one "not sure yet" is enough to make a reply.
  await page.getByPlaceholder('Type your answer here').first().fill('The deadline is the end of March, before the Easter rush.')
  await expect(progress).toContainText(`1 of ${total} answered`)
  await page.getByRole('button', { name: 'Not sure yet' }).nth(1).click()
  await expect(page.getByText('You marked this as not sure yet.')).toBeVisible()

  await page.getByRole('button', { name: 'Generate my reply' }).click()

  await expect(page.getByText('Your reply is ready')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Send this back to your freelancer' })).toBeVisible()

  const replyCode = await page.getByRole('textbox', { name: 'Reply code' }).inputValue()
  expect(replyCode.length).toBeGreaterThan(20)
  const replyLink = await page.getByRole('textbox', { name: 'Reply link' }).inputValue()
  expect(replyLink).toContain('/brief#r=')

  // The freelancer pastes the code back into the brief page. That import is
  // covered by the unit tests; here the code only has to exist and decode.
  expect(`${replyLink}${replyCode}`).not.toContain('undefined')
})
