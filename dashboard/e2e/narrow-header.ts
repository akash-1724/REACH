import { expect, type Page } from "@playwright/test"

export async function checkNestedHeader(page: Page) {
  const original = page.viewportSize()!
  const context = page.getByRole("group", { name: "Page context" })
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 800 })
    const parent = context.getByRole("link")
    await parent.press("Shift+Tab")
    await page.keyboard.press("Tab")
    await expect(parent).toBeFocused()
    await expect(parent).toHaveCSS("outline-style", "solid")
    await expect
      .poll(() =>
        context.evaluate((el) => {
          const bounds = el.getBoundingClientRect()
          return (
            document.documentElement.scrollWidth <= innerWidth &&
            Array.from(el.closest("header")!.querySelectorAll("button")).every(
              (button) => button.getBoundingClientRect().bottom <= bounds.top
            )
          )
        })
      )
      .toBe(true)
  }
  await page.setViewportSize(original)
}
