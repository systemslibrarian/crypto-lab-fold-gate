import { expect, test } from '@playwright/test'
import { auditControlNames, formatControlNameFailures } from './control-names'
import { auditTextContrast } from './contrast'
import { axeFindings, openLab } from './gate'
import { NON_TEXT_BASELINE } from './nontext-baseline'
import { auditNonTextContrast } from './nontext'

test.beforeEach(async ({ page }) => openLab(page))

test('has no WCAG A/AA or landmark findings in shipped states', async ({ page }) => {
  expect(await axeFindings(page)).toEqual([])
  // axe's `label` rule accepts a bare `placeholder` as an accessible name, so a
  // deleted label can leave this gate green. See `control-names.ts`.
  expect(formatControlNameFailures(await auditControlNames(page)), 'form controls named only by placeholder/title on arrival').toEqual([])
  await page.getByRole('button', { name: 'Show plain fold' }).click()
  await page.getByRole('button', { name: 'Compute cross term T' }).click()
  await page.getByRole('button', { name: 'Derive r and relax' }).click()
  await page.getByRole('button', { name: 'Fold 8 steps' }).click()
  await expect(page.getByText('FOLDED 8 → 1, VALID')).toBeVisible()
  await page.getByRole('button', { name: 'Open final W′ and E′' }).click()
  expect(await axeFindings(page)).toEqual([])
  expect(formatControlNameFailures(await auditControlNames(page)), 'form controls named only by placeholder/title after folding').toEqual([])
})

test('passes arithmetic text and non-text contrast audits', async ({ page }) => {
  const textFindings = await auditTextContrast(page)
  expect(textFindings, JSON.stringify(textFindings, null, 2)).toEqual([])
  const nonTextFindings = await auditNonTextContrast(page)
  const unbaselined = nonTextFindings.filter((finding) => !NON_TEXT_BASELINE.includes(finding.selector))
  expect(unbaselined, JSON.stringify(unbaselined, null, 2)).toEqual([])
})

test('supports keyboard focus and a narrow viewport without overflow', async ({ page }) => {
  await page.keyboard.press('Tab')
  await expect(page.locator('.skip-link')).toBeFocused()
  await page.setViewportSize({ width: 390, height: 844 })
  const dimensions = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }))
  expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.client)
})
test('the finished and the stopped Challenge pass the same audits', async ({ page }) => {
  test.setTimeout(240_000)
  const audit = async (state: string): Promise<void> => {
    expect(await axeFindings(page), `axe: ${state}`).toEqual([])
    expect(await auditTextContrast(page), `text contrast: ${state}`).toEqual([])
    expect(await auditNonTextContrast(page), `non-text contrast: ${state}`).toEqual([])
    expect(formatControlNameFailures(await auditControlNames(page)), `control names: ${state}`).toEqual([])
  }
  // Every folded part open, once with a finished batch and once with a run that stopped on an error.
  for (const summary of await page.locator('#challenge summary:visible').all()) await summary.click()
  await page.locator('#student-load-worked').click()
  await page.locator('#student-run').click()
  await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'complete', { timeout: 120_000 })
  await expect(page.locator('#student-wins')).toHaveText('10')
  await audit('Challenge result')
  await page.locator('#student-code').fill('def forge(oracle) -> dict:\n    raise RuntimeError("stopped on purpose")\n')
  await page.locator('#student-run').click()
  await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'error', { timeout: 120_000 })
  await audit('Challenge error')
})
