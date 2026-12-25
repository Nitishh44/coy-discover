"use client";

import { Icon } from "@/app/components/Icon";
import type { AuthMode } from "./AuthModal";

type LandingGateProps = {
  onOpenAuth: (mode: AuthMode) => void;
};

export function LandingGate({ onOpenAuth }: LandingGateProps) {
  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-[#fbf9f6] text-[#292725]">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-2 px-4 py-4 sm:px-6 sm:py-5">
        <div className="flex min-w-0 shrink-0 items-center gap-2 sm:gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-[#fff0ed] text-[#df6573] shadow-sm sm:h-10 sm:w-10">
            <Icon name="sparkles" className="h-4 w-4 sm:h-5 sm:w-5" />
          </div>
          <div className="min-w-0">
            <p className="font-serif text-lg leading-none text-[#292725] sm:text-xl">
              RoleSwipe
            </p>
            <p className="mt-0.5 text-[9px] font-semibold tracking-[0.16em] text-[#b47b76] uppercase sm:text-[10px]">
              Job Discovery
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
          <button
            type="button"
            onClick={() => onOpenAuth("login")}
            className="cursor-pointer whitespace-nowrap rounded-xl border border-[#e7ddd6] bg-white px-3 py-1.5 text-xs font-semibold text-[#3f3935] transition hover:border-[#df6573] hover:text-[#c84e5d] sm:px-4 sm:py-2"
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => onOpenAuth("signup")}
            className="cursor-pointer whitespace-nowrap rounded-xl bg-[#df6573] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#c84e5d] sm:px-4 sm:py-2"
          >
            Sign up
          </button>
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-6xl items-center gap-8 px-4 pt-6 pb-14 sm:gap-12 sm:px-6 sm:pt-10 sm:pb-20 lg:grid-cols-2 lg:pt-20">
        <div className="min-w-0">
          <h1 className="font-serif text-3xl leading-[1.15] break-words text-[#292725] sm:text-5xl lg:text-6xl">
            Swipe smarter. Land roles that actually fit your stack.
          </h1>

          <p className="mt-4 max-w-lg text-sm leading-relaxed text-[#6f665f] sm:mt-5 sm:text-base">
            Score every opening against your resume, track saved roles, check
            your ATS score, and discover relevant jobs — or sign up as a
            Company to post open positions.
          </p>

          <div className="mt-6 flex flex-col gap-2.5 sm:mt-8 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
            <button
              type="button"
              onClick={() => onOpenAuth("signup")}
              className="w-full cursor-pointer rounded-xl bg-[#df6573] px-6 py-3 text-center text-sm font-semibold text-white shadow-sm transition hover:bg-[#c84e5d] sm:w-auto"
            >
              Get started free
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth("login")}
              className="w-full cursor-pointer rounded-xl border border-[#e3d7ce] bg-white px-6 py-3 text-center text-sm font-semibold text-[#3f3935] transition hover:border-[#df6573] hover:text-[#c84e5d] sm:w-auto"
            >
              I already have an account
            </button>
          </div>
        </div>

        <div className="relative min-w-0">
          <div className="w-full rounded-3xl border border-[#eee5df] bg-white p-4 shadow-[0_28px_80px_rgb(38_31_28_/_10%)] sm:p-6">
            <div className="flex items-start justify-between gap-3 border-b border-[#f2eae4] pb-4">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold tracking-[0.14em] text-[#b47b76] uppercase">
                  Sample Match
                </p>
                <h2 className="mt-1 font-serif text-xl break-words text-[#292725] sm:text-2xl">
                  Frontend Developer
                </h2>
                <p className="text-xs text-[#7f7872]">
                  Acme Labs · Bengaluru / Hybrid
                </p>
              </div>
              <div className="shrink-0 rounded-2xl bg-[#fff4f6] px-3 py-2 text-center sm:px-3.5">
                <p className="text-base font-bold text-[#df6573] sm:text-lg">
                  92%
                </p>
                <p className="text-[10px] font-semibold text-[#b47b76]">
                  Match
                </p>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {["React", "Next.js", "TypeScript", "Tailwind CSS", "REST API"].map(
                (skill) => (
                  <span
                    key={skill}
                    className="rounded-full border border-[#ece4dd] bg-[#fbf9f6] px-3 py-1 text-xs font-medium text-[#4e4640]"
                  >
                    {skill}
                  </span>
                ),
              )}
            </div>

            <div className="mt-5 grid grid-cols-3 gap-2 sm:mt-6 sm:gap-3">
              {[
                { label: "ATS Check", value: "Instant" },
                { label: "Matching", value: "Smart" },
                { label: "Accounts", value: "2 Roles" },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="min-w-0 rounded-2xl border border-[#f2eae4] bg-[#fbf9f6] p-2.5 text-center sm:p-3"
                >
                  <p className="truncate text-xs font-bold text-[#292725] sm:text-sm">
                    {stat.value}
                  </p>
                  <p className="mt-0.5 truncate text-[10px] font-semibold text-[#8e847c]">
                    {stat.label}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </main>
      <footer className="mx-auto w-full max-w-6xl border-t border-[#efe6df] px-4 py-5 text-center sm:px-6">
        <p className="text-xs text-[#8e847c]">
          Built by{" "}
          <span className="font-semibold text-[#3f3935]">Nitish Gupta</span>
        </p>
      </footer>
    </div>
  );
}