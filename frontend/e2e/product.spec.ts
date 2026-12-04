import { expect, test, type Page } from "@playwright/test"
import { mkdir } from "node:fs/promises"
import { fileURLToPath } from "node:url"

const images = fileURLToPath(new URL("../../docs/screenshots/", import.meta.url))

async function capture(page: Page, name: string) {
  if (process.env.SENTINEL_SCREENSHOTS !== "1") return
  await mkdir(images, { recursive: true })
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: images + name + ".png", animations: "disabled" })
}

test("public monitor filters synthetic events and opens their details", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/security/i)
  await capture(page, "public-homepage")
  await page.getByRole("combobox", { name: "Filter sample events" }).selectOption("errors")
  const events = page.locator("button.sl-event")
  await expect(events).toHaveCount(4)
  for (const event of await events.all()) await expect(event).toHaveText(/(401|503)$/)
  await events.first().click()
  await expect(page.getByRole("status")).toContainText("HTTP")
  await page.getByRole("button", { name: "Close event details" }).click()
  await expect(page.getByRole("status")).toHaveCount(0)
  await page.getByRole("button", { name: "Use light mode" }).click()
  await expect(page.locator(".sl-home")).toHaveClass(/sl-light/)
  await page.getByRole("button", { name: "Afficher en français" }).click()
  await expect(page.locator(".sl-home")).toHaveAttribute("lang", "fr")
})

for (const width of [320, 375, 768, 1024, 1440, 1600]) {
  test(`homepage fits ${width}px and retains a workspace entry`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto("/")
    await expect(page.getByRole("link", { name: "Create workspace" })).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow).toBeLessThanOrEqual(1)
    if (width === 375) {
      await capture(page, "mobile-homepage")
      await page.getByRole("button", { name: "Toggle navigation" }).click()
      await expect(page.getByRole("navigation").getByRole("link", { name: "Documentation" })).toBeVisible()
    }
  })
}
