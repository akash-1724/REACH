import { expect, test, type Locator } from "@playwright/test"

async function fits(dialog: Locator) {
  await expect(dialog).toBeInViewport({ ratio: 0.99 })
  expect(await dialog.evaluate(el => ({
    dialog: el.scrollWidth - el.clientWidth,
    page: document.documentElement.scrollWidth - innerWidth,
  }))).toEqual({dialog: 0, page: 0})
}

for (const [index, variant] of ["320-light","320-dark","390-light","390-dark"].entries()) {
  test(`keyboard confirmations ${variant}`, async ({page}) => {
    test.setTimeout(180000)
    page.setDefaultTimeout(8000)
    const [width, theme] = variant.split("-")
    await page.setViewportSize({width:Number(width), height:640})
    await page.emulateMedia({reducedMotion:"reduce", colorScheme: theme === "dark" ? "dark" : "light"})
    const [a,b,c] = JSON.parse(process.env[`REACH_DIALOG_CASES_${index}`]!)
    const button = (name:string) => page.getByRole("button",{name,exact:true})
    await page.goto("/login")
    await page.getByLabel("Username",{exact:true}).fill(`dialog-reviewer-${index}`)
    await page.getByLabel("Password",{exact:true}).fill(process.env[`REACH_DIALOG_PASSWORD_${index}`]!)
    await button("Sign in").press("Enter")
    await page.getByRole("button",{name:/Account menu/}).press("Enter")
    await page.getByRole("menuitemradio",{name:theme === "dark" ? "Dark" : "Light"}).press("Enter")
    await page.goto("/coordinator/verification")
    await expect(page.locator("html")).toHaveClass(new RegExp(theme))
    const open = async (id:string) => button(`Open case ${id}`).press("Enter")
    const compare = async (id:string) => {
      await page.getByLabel("Comparison case ID").fill(id)
      await button("Compare cases").press("Enter")
      await expect(page.getByRole("region",{name:"Case comparison"})).toContainText(id)
    }
    const dialog = page.getByRole("dialog")
    const reason = dialog.getByLabel(/Reason|Clarification question/)
    const writes:string[] = []
    page.on("request", req => {
      if (req.url().endsWith("/verification/actions")) writes.push(req.postDataJSON().kind)
    })
    async function action(name:string, kind:string, prepare?:()=>Promise<unknown>) {
      await test.step(name, async () => {
        const trigger = button(name)
        const count = writes.length
        for (const cancel of [true,false]) {
          await expect(trigger).toBeEnabled()
          await trigger.press("Enter")
          await expect(dialog).toHaveAccessibleName(name)
          await fits(dialog)
          await prepare?.()
          const review = button(kind==="policy" ? "Preview policy impact" : "Review action")
          if (cancel) {
            await review.press("Enter")
            await expect(reason).toBeFocused()
            await expect(button("Confirm action")).toHaveCount(0)
          }
          const text = "Training calls confirm the same flood at the east gate."
          await reason.fill(text)
          await page.keyboard.press("Tab")
          await expect(button("Cancel")).toBeFocused()
          await page.keyboard.press("Tab")
          await expect(review).toBeFocused()
          await page.keyboard.press("Enter")
          await expect(dialog.getByRole("heading",{name:"Review before confirming"})).toBeFocused()
          await expect(dialog).toContainText(text)
          await fits(dialog)
          await page.keyboard.press("Tab")
          await expect(button("Cancel")).toBeFocused()
          if (cancel) {
            page.once("dialog", async prompt => { await prompt.accept() })
            await page.keyboard.press("Enter")
            await expect(dialog).toBeHidden()
            await expect(trigger).toBeFocused()
            expect(writes).toHaveLength(count)
            continue
          }
          await page.keyboard.press("Tab")
          await expect(button("Back to edit")).toBeFocused()
          await page.keyboard.press("Tab")
          await expect(button("Confirm action")).toBeFocused()
          await expect(button("Confirm action")).toBeInViewport({ratio:0.99})
          const tops = await dialog.locator("button").evaluateAll(nodes =>
            nodes.map(node => node.getBoundingClientRect().top))
          expect(tops).toEqual([...tops].sort((a,b)=>a-b))
          if (process.env.REACH_E2E_SOS_SCREENSHOTS === "1") {
            await page.screenshot({path:`playwright-report/qa/dialog-${kind}-${variant}.png`,animations:"disabled"})
          }
          const url = "**/api/v1/verification/actions"
          const loseReceipt = index === 0 && kind === "policy"
          let original: unknown
          if (loseReceipt) {
            await page.route(url, async route => {
              original = route.request().postDataJSON()
              const committed = await route.fetch()
              expect(committed.status()).toBe(200)
              await route.abort("failed")
            }, {times:1})
            await page.keyboard.press("Enter")
            await expect(dialog.getByRole("heading",{name:"Action outcome unconfirmed"})).toBeVisible()
            await expect(dialog.getByRole("alert")).toBeFocused()
            await fits(dialog)
            await page.keyboard.press("Tab")
            await expect(button("Cancel")).toBeFocused()
            await page.keyboard.press("Tab")
            await expect(button("Retry exact action")).toBeFocused()
          }
          const response = page.waitForResponse(url)
          await page.keyboard.press("Enter")
          const result = await response
          expect(result.status()).toBe(200)
          if (loseReceipt) expect(result.request().postDataJSON()).toEqual(original)
          await expect(dialog).toBeHidden()
          expect(writes.slice(count)).toEqual(loseReceipt ? [kind,kind] : [kind])
        }
      })
    }
    await open(a)
    await action("Defer verification","defer")
    await action("Request clarification","clarify")
    await action("Confirm reported needs","confirm")
    await action("Correct verified needs","correct",()=>dialog.getByLabel(/Verified needs/).fill("evacuation"))
    await compare(c)
    await action("Keep cases separate","separate")
    await compare(b)
    await action("Flag possible duplicate","candidate")
    await action("Link cases","link",()=>dialog.getByLabel("Shared case anchor").selectOption(a))
    await action("Reverse link","unlink")
    await page.goto("/coordinator/alerts")
    await action("Edit policy","policy",async()=>{
      await dialog.getByLabel("Stale interval (minutes)").fill("60")
      await dialog.getByLabel("Level name 1").fill("Routine")
      await dialog.getByLabel("Follow-up minutes 1").fill("10")
      await dialog.getByLabel("Escalation minutes 1").fill("120")
    })
    const urgency = () => action("Confirm urgency","urgency",()=>dialog.getByRole("combobox").selectOption({label:"Routine"}))
    await open(a)
    await urgency()
    await action("Acknowledge alert","acknowledge")
    await action("Escalate alert","escalate")
    await action("Record follow-up","followup")
    await open(c)
    await urgency()
    await action("Move queue position","override",()=>dialog.getByRole("spinbutton").fill("1"))
    await action("Withdraw override","withdraw")
    expect(new Set(writes).size).toBe(15)
  })
}
