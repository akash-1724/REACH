import { useState, type ReactNode } from "react"
import { Link, NavLink, useLocation } from "react-router-dom"
import { ChevronDown, ChevronRight, LogOut, Menu, PanelLeftClose, PanelLeftOpen, UserRound } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { useTheme } from "@/components/theme-provider"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import type { Principal } from "./auth-api"
import { navigation, pages, permitted } from "./dashboard-routes"
import { Brand } from "./public-entry"
import { ConnectionIndicator } from "./connection-indicator"

type ShellProps = {
  principal: Principal
  title: string
  signingOut: boolean
  signOut: () => void
  children: ReactNode
}

function AppearanceMenu() {
  const {theme, setTheme} = useTheme()
  return <>
    <DropdownMenuSeparator />
    <DropdownMenuLabel>Appearance</DropdownMenuLabel>
    <DropdownMenuRadioGroup aria-label="Appearance" value={theme} onValueChange={value => {
      if (value === "light" || value === "dark" || value === "system") setTheme(value)
    }}>
      <DropdownMenuRadioItem value="light">Light</DropdownMenuRadioItem>
      <DropdownMenuRadioItem value="dark">Dark</DropdownMenuRadioItem>
      <DropdownMenuRadioItem value="system">System</DropdownMenuRadioItem>
    </DropdownMenuRadioGroup>
    <DropdownMenuSeparator />
  </>
}

export function DashboardShell({ principal, title, signingOut, signOut, children }: ShellProps) {
  const [collapsed, setCollapsed] = useState(false)
  const [open, setOpen] = useState(false)
  const location = useLocation()
  const items = navigation.filter(item => permitted(item, principal.permissions))
  const parent = items.find(item => !item.end && location.pathname.startsWith(item.path + "/"))
  const role = principal.role.replaceAll("_", " ")
  const initials = principal.username.slice(0, 2).toUpperCase()
  const destination = (path: string) => parent?.path === path ? path + location.search : path

  function sidebar(compact: boolean) {
    return <>
      <div className="flex h-[68px] shrink-0 items-center border-b border-sidebar-border px-5"><Brand compact={compact} /></div>
      <nav aria-label="Dashboard navigation" className="min-h-0 flex-1 overflow-y-auto px-4 py-5">
        {items.map(({ title, path, icon: Icon, group, end }, index) => {
          const link = <NavLink end={end} to={destination(path)} aria-label={title} onClick={() => setOpen(false)}
            className={({ isActive }) => `flex min-h-11 items-center gap-3 rounded-lg px-3 font-medium ${isActive ? "bg-sidebar-accent text-white" : "text-slate-300 hover:bg-(--sidebar-hover) hover:text-white"}`}>
            <Icon className="size-5 shrink-0" aria-hidden />
            {!compact && title}
          </NavLink>
          return <div key={path} className={index ? group ? "mt-6" : "mt-1" : ""}>
            {group && !compact && <p className="mb-2 px-3 text-[11px] font-semibold tracking-widest text-slate-400 uppercase">{group}</p>}
            {compact ? <Tooltip><TooltipTrigger asChild>{link}</TooltipTrigger><TooltipContent side="right" sideOffset={10}>{title}</TooltipContent></Tooltip> : link}
          </div>
        })}
      </nav>
      <div className="flex items-center gap-3 border-t border-sidebar-border p-5">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-sidebar-accent font-semibold text-white">{initials}</span>
        {!compact && <div className="min-w-0"><p className="truncate font-semibold" title={principal.username}>{principal.username}</p><p className="mt-1 text-xs text-slate-300 capitalize">{role}</p></div>}
      </div>
    </>
  }

  return <TooltipProvider>
    <div className={`min-h-svh lg:grid ${collapsed ? "lg:grid-cols-[80px_minmax(0,1fr)]" : "lg:grid-cols-[280px_minmax(0,1fr)]"}`}>
      <aside className="sticky top-0 hidden h-svh flex-col bg-sidebar text-sidebar-foreground lg:flex">{sidebar(collapsed)}</aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex min-h-[68px] flex-wrap items-center gap-3 border-b bg-card px-4 py-3 sm:px-6 lg:px-8">
          <Button variant="ghost" size="icon" className="hidden lg:inline-flex" aria-label={collapsed ? "Expand navigation" : "Collapse navigation"} aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>
            {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
          </Button>
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open navigation"><Menu /></Button>
            </SheetTrigger>
            <SheetContent side="left" aria-describedby={undefined} className="w-[min(280px,90vw)] gap-0 border-none bg-sidebar p-0 text-sidebar-foreground">
              <SheetTitle className="sr-only">Navigation</SheetTitle>
              {sidebar(false)}
            </SheetContent>
          </Sheet>
          <div aria-label="Page context" role="group" className="order-last flex w-full min-w-0 items-center gap-2 [overflow-wrap:anywhere] md:order-none md:w-auto md:flex-1">
            {parent && <><Link className="text-muted-foreground hover:underline" aria-label={`Back to ${parent.title}`} to={destination(parent.path)}>{parent.title}</Link><ChevronRight size={15} className="shrink-0" /></>}
            <span className="font-semibold">{title}</span>
          </div>
          <div className="mr-auto min-w-0 max-w-full md:mr-0 md:max-w-[30%]"><ConnectionIndicator /></div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" aria-label={`Account menu for ${principal.username}`} className="gap-2"><UserRound /><ChevronDown /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="shadow-[0px_0px_0px_1px_rgba(0,0,0,0.06),0px_1px_1px_-0.5px_rgba(0,0,0,0.06),0px_3px_3px_-1.5px_rgba(0,0,0,0.06),_0px_6px_6px_-3px_rgba(0,0,0,0.06),0px_12px_12px_-6px_rgba(0,0,0,0.06),0px_24px_24px_-12px_rgba(0,0,0,0.06)]">
              <DropdownMenuLabel className="max-w-60 break-all">{principal.username}</DropdownMenuLabel>
              {permitted(pages.profile, principal.permissions) && <DropdownMenuItem asChild><Link to="/profile">My profile</Link></DropdownMenuItem>}
              <AppearanceMenu />
              <DropdownMenuItem disabled={signingOut} onSelect={signOut}>Sign out</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button variant="outline" onClick={signOut} disabled={signingOut}><LogOut />{signingOut ? "Signing out…" : "Sign out"}</Button>
        </header>
        <main className="mx-auto grid max-w-[1440px] grid-cols-[minmax(0,1fr)] gap-6 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  </TooltipProvider>
}
