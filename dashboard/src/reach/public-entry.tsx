import { ArrowRight, LifeBuoy, ShieldCheck, Waves } from "lucide-react"
import { Link } from "react-router-dom"
import { Button } from "@/components/ui/button"

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-3 text-white">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-blue-600">
        <Waves aria-hidden size={24} />
      </span>
      <span className={compact ? "sr-only" : "text-xl font-bold tracking-[.12em]"}>REACH</span>
    </span>
  )
}

// A schematic rescue scene, separate from any operational map or live data.
export function RescueScene() {
  return (
    <svg aria-hidden="true" viewBox="0 0 560 320" className="block w-full" fill="none">
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#0b1b32" /><stop offset="1" stopColor="#4773a7" />
        </linearGradient>
        <g id="tree" fill="#09192e"><path d="M0 0l-8 18h4l-7 13h9v8h4v-8h9L4 18h4Z" /></g>
      </defs>
      <path fill="url(#sky)" d="M0 0h560v320H0z" />
      <circle cx="390" cy="141" r="71" fill="#ffdaaa" />
      <path stroke="#aec9e6" opacity=".5" strokeLinecap="round" strokeWidth="2" d="M38 82h90m-28-9h72m273-8h64m-94 9h51M218 131h80" />
      <path fill="#5279a4" d="M0 133l47-25 61 44 60-35 88 62 65-43 43 17 81-58 67 42 48-24v207H0Z" />
      <path fill="#a3bfdb" d="M393 132l52-37 44 28-40-15-13 12-3-7ZM142 132l26-15 44 31-44-21-5 6Z" />
      <path fill="#284b76" d="M0 119l95 39 31-1 82 46 82-28 39 11 83-41 36 9 112-46v212H0Z" />
      <path fill="#183656" d="M0 177l112 29 56-16 106 34 106-29 61-3 64-35 55-7v170H0Z" />
      <path fill="#668cb5" d="M0 223h560v97H0z" />
      <path fill="#ffdaaa" d="M324 224h117l-69 4 42 3-91 2 30-4-42-2zm-34 14h94l-41 4 34 4-94-3 47-3zm-22 13 110 2-46 5z" />
      <path fill="#102744" d="M0 185l216 50-38 9 174 24-123 52H0ZM560 182l-110 41 55 5-115 21 170 71Z" />
      <path stroke="#a6c3e1" strokeWidth="2" d="M212 240h49m-3 8h24m-6-18h35m57 34h74m-122 15h82" />
      <g fill="#09192e">
        <path d="M84 236v-34l32-23 32 23v34zm64 0v-23l18-13 23 14v22z" />
        <path d="M0 231l97-8 76 15-27 9 102 18-34 9 119 46H0zm560-15-92 19 24 7-88 16 28 6-156 56h284Z" />
      </g>
      <path fill="#ffdaaa" d="M101 207h7v11h-7zm13 0h7v11h-7zm48 7h7v9h-7zm14 0h7v9h-7z" />
      <use href="#tree" transform="translate(65 153) scale(2)" />
      <use href="#tree" transform="translate(33 138) scale(2.6)" />
      <use href="#tree" transform="translate(525 120) scale(3)" />
      <use href="#tree" transform="translate(487 165) scale(2)" />
      <use href="#tree" transform="translate(464 186) scale(1.4)" />
      <g transform="translate(252 83) rotate(7)" stroke="#07111f" strokeLinejoin="round">
        <path strokeWidth="3" d="M-70-23H73M0-23v14M-18 13l-3 9m38-9 3 9m-53 0h67l5-4" />
        <path fill="#e8f1ff" strokeWidth="2" d="M-27-5l-54-6-7-12h-6l4 20 63 7 8 11h46q26-3 8-18l-13-8h-41z" />
        <path fill="#16314f" d="M15-8h7L36 2H17zm-12 0h8l2 10H3z" />
        <path fill="#dc2626" stroke="none" d="M-14-5h5v5h5v5h-5v5h-5V5h-5V0h5z" />
        <circle cx="-88" cy="-9" r="9" />
      </g>
    </svg>
  )
}

export function Welcome() {
  return (
    <div className="min-h-svh">
      <header className="bg-sidebar">
        <div className="mx-auto flex h-[72px] max-w-6xl items-center justify-between px-5 sm:px-8">
          <Brand />
          <Link className="flex items-center gap-2 font-medium text-white hover:underline" to="/login">Sign in <ArrowRight size={16} /></Link>
        </div>
      </header>
      <main className="mx-auto grid min-h-[calc(100svh-72px)] max-w-6xl content-center gap-8 px-5 py-10 sm:px-8">
        <section className="grid items-center gap-8 lg:grid-cols-2 lg:gap-14">
          <div>
            <p className="mb-4 flex items-center gap-2 text-sm font-semibold text-blue-700 dark:text-blue-300"><LifeBuoy size={18} /> REACH operations</p>
            <h1 className="text-balance">Emergency response coordination</h1>
            <p className="mt-4 max-w-md text-base leading-7 text-slate-600 dark:text-slate-300">
              Review incoming SOS reports, follow incident updates and manage staff access in one workspace.
            </p>
            <Button asChild className="mt-7 h-11 gap-4 px-5">
              <Link to="/login">Staff sign-in <ArrowRight /></Link>
            </Button>
          </div>
          <div className="overflow-hidden rounded-2xl"><RescueScene /></div>
        </section>
        <section className="flex items-start gap-4 rounded-xl border bg-card p-5">
          <ShieldCheck className="shrink-0 text-muted-foreground" />
          <div>
            <h2 className="font-semibold">Before you sign in</h2>
            <p className="mt-1 text-slate-600 dark:text-slate-300">Use test accounts and synthetic data only. This site cannot dispatch help. In an emergency, contact your local emergency services.</p>
          </div>
        </section>
      </main>
    </div>
  )
}
