import { expect, type Page } from "@playwright/test"

export async function reviewLayout(page: Page, name: string) {
  const viewport = page.viewportSize()!
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.evaluate(() => document.fonts.ready)
  const original = await page.locator("html").getAttribute("class")
  for (const width of [1280, 320, 360, 390, 768, 1024, 1920]) {
    await page.setViewportSize({ width, height: width === 1280 ? 720 : 850 })
    for (const theme of ["light", "dark"]) {
      await page.evaluate((mode) => {
        document.documentElement.classList.toggle("dark", mode === "dark")
        document.documentElement.classList.toggle("light", mode === "light")
        window.scrollTo(0, 0)
      }, theme)
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth
      )
      expect(overflow, `${name}, ${width}px ${theme}`).toBeLessThanOrEqual(0)
      const controls = page.locator(
        "main button:visible,main input:visible,main textarea:visible,main select:visible"
      )
      const missing = await controls.evaluateAll((nodes) =>
        nodes
          .filter(
            (node) =>
              !node.textContent?.trim() &&
              !node.getAttribute("aria-label") &&
              !node.getAttribute("aria-labelledby") &&
              !node.closest("label") &&
              !(node as HTMLInputElement).labels?.length
          )
          .map((node) => node.outerHTML.slice(0, 100))
      )
      expect(missing, `${name}: unlabelled controls`).toEqual([])
      if (width === 1280) {
        const ratios = await page.evaluate(() => {
          const canvas=document.createElement("canvas")
          canvas.width=canvas.height=1
          const ctx=canvas.getContext("2d",{willReadFrequently:true})!
          const light=()=>{
            const values=Array.from(ctx.getImageData(0,0,1,1).data).map(v=>v/255)
              .map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4)
            return values[0]*0.2126+values[1]*0.7152+values[2]*0.0722
          }
          const ratio=(el:Element,property:"color"|"borderTopColor")=>{
            const layers:string[]=[]
            for(let p:Element|null=el;p;p=p.parentElement) layers.unshift(getComputedStyle(p).backgroundColor)
            const paint=(color:string)=>{ctx.fillStyle=color;ctx.fillRect(0,0,1,1)}
            paint("white")
            layers.forEach(paint)
            const bg=light()
            paint(getComputedStyle(el)[property])
            const fg=light()
            return (Math.max(bg,fg)+0.05)/(Math.min(bg,fg)+0.05)
          }
          const samples=(selector:string,property:"color"|"borderTopColor")=>{
            const elements=[...document.querySelectorAll(selector)].filter(el=>el.getClientRects().length)
            if(!elements.length) throw new Error(`Missing contrast sample ${selector}`)
            return Math.min(...elements.map(el=>ratio(el,property)))
          }
          return {text:samples("main p.text-muted-foreground,main [data-slot=status-pill]","color"),
            boundary:samples("main select,main input","borderTopColor")}
        })
        console.log(`${name} ${theme} contrast: text ${ratios.text.toFixed(2)}, boundary ${ratios.boundary.toFixed(2)}`)
        expect(ratios.text).toBeGreaterThanOrEqual(4.5)
        expect(ratios.boundary).toBeGreaterThanOrEqual(3)
      }
      if (process.env.REACH_E2E_SOS_SCREENSHOTS === "1") {
        await page.screenshot({
          path: `playwright-report/qa/${name}-${width}-${theme}.png`,
          animations: "disabled",
          fullPage: true,
        })
      }
    }
  }
  // At 200% browser zoom the layout viewport halves and devicePixelRatio doubles.
  // CSS zoom alone leaves desktop media queries enabled.
  await page.evaluate((value) => { document.documentElement.className = value ?? "" }, original)
  const session = await page.context().newCDPSession(page)
  await session.send("Emulation.setDeviceMetricsOverride", {
    width: Math.floor(viewport.width / 2), height: Math.floor(viewport.height / 2),
    deviceScaleFactor: 2, mobile: false,
  })
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  ).toBe(true)
  await session.send("Emulation.clearDeviceMetricsOverride")
  await session.detach()
  await page.setViewportSize(viewport)
}
