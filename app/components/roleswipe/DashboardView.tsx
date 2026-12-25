"use client";

import { Icon } from "@/app/components/Icon";
import type {
  CandidateProfileDTO,
  RoleSwipeDashboardStats,
} from "@/lib/roleswipe/types";
import {
  SAVED_STATUS_META,
  WORK_MODE_LABELS,
  getScoreTone,
  type RoleSwipeTab,
} from "./ui-helpers";

type DashboardViewProps = {
  candidate: CandidateProfileDTO;
  stats: RoleSwipeDashboardStats;
  onNavigate: (tab: RoleSwipeTab) => void;
  onOpenPasteJd?: () => void;
};

export function DashboardView({
  candidate,
  stats,
  onNavigate,
  onOpenPasteJd,
}: DashboardViewProps) {
  const maxMissingCount = Math.max(
    1,
    ...stats.topMissingSkills.map((item) => item.count),
  );
  const pipelineCount = stats.appliedCount + stats.interviewCount + stats.offerCount;

  const displayName =
    candidate.fullName.trim() && candidate.fullName !== "Demo Fresher"
      ? candidate.fullName.trim().split(/\s+/)[0]
      : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.16em] text-[#b47b76] uppercase">
            RoleSwipe Workspace
          </p>
          <h1 className="mt-1 font-serif text-3xl tracking-tight text-[#292725] sm:text-4xl">
            {displayName ? `Welcome back, ${displayName}` : "Your fresher job radar"}
          </h1>
          <p className="mt-1.5 max-w-xl text-sm text-[#7f7872]">
            Swipe through openings scored against your resume, catch hidden experience
            requirements early, and track outreach from one place.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate("discover")}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#df6573] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#c84e5d]"
          >
            <Icon name="discover" className="h-4 w-4" />
            <span>Start Swiping</span>
          </button>
          {onOpenPasteJd ? (
            <button
              type="button"
              onClick={onOpenPasteJd}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#e7ddd6] bg-white px-4 py-2.5 text-sm font-semibold text-[#3f3935] transition hover:border-[#df6573] hover:text-[#c84e5d]"
            >
              <Icon name="sparkles" className="h-4 w-4" />
              <span>Paste a JD</span>
            </button>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <div className="rounded-2xl border border-[#eee5df] bg-white p-4 shadow-[0_8px_24px_rgb(91_72_61_/_4%)]">
          <p className="text-xs font-medium text-[#8a827b]">Ready to swipe</p>
          <p className="mt-2 font-serif text-3xl text-[#292725]">{stats.remainingJobs}</p>
          <p className="mt-1 text-xs text-[#9b938c]">of {stats.totalJobs} active roles</p>
        </div>

        <div className="rounded-2xl border border-[#eee5df] bg-white p-4 shadow-[0_8px_24px_rgb(91_72_61_/_4%)]">
          <p className="text-xs font-medium text-[#8a827b]">Saved roles</p>
          <p className="mt-2 font-serif text-3xl text-[#c84e5d]">{stats.savedCount}</p>
          <p className="mt-1 text-xs text-[#9b938c]">{stats.skippedCount} skipped</p>
        </div>

        <div className="rounded-2xl border border-[#eee5df] bg-white p-4 shadow-[0_8px_24px_rgb(91_72_61_/_4%)]">
          <p className="text-xs font-medium text-[#8a827b]">Active pipeline</p>
          <p className="mt-2 font-serif text-3xl text-[#2f6497]">{pipelineCount}</p>
          <p className="mt-1 text-xs text-[#9b938c]">
            {stats.appliedCount} applied · {stats.interviewCount} interview
          </p>
        </div>

        <div className="rounded-2xl border border-[#eee5df] bg-white p-4 shadow-[0_8px_24px_rgb(91_72_61_/_4%)]">
          <p className="text-xs font-medium text-[#8a827b]">Avg saved match</p>
          <p className="mt-2 font-serif text-3xl text-[#267050]">
            {stats.savedCount > 0 ? `${stats.avgMatchScore}%` : "—"}
          </p>
          <p className="mt-1 text-xs text-[#b43647]">
            {stats.hiddenExpCount} hidden 2+ yrs flagged
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="rounded-2xl border border-[#eee5df] bg-white p-5 shadow-[0_10px_28px_rgb(91_72_61_/_4%)]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-serif text-xl text-[#292725]">Top missing skills</h2>
              <p className="mt-0.5 text-xs text-[#8a827b]">
                {stats.savedCount > 0
                  ? "Most common skill gaps across your saved roles."
                  : "Preview of gaps across roles waiting in your feed."}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("profile")}
              className="cursor-pointer text-xs font-semibold text-[#c84e5d] hover:underline"
            >
              Update resume
            </button>
          </div>

          {stats.topMissingSkills.length === 0 ? (
            <div className="mt-5 rounded-xl border border-dashed border-[#e8dfd8] bg-[#fbf9f6] p-4 text-sm text-[#7f7872]">
              No recurring skill gaps detected yet. Paste a target job description or
              keep swiping to surface gaps.
            </div>
          ) : (
            <ul className="mt-5 space-y-3.5">
              {stats.topMissingSkills.map((item) => {
                const widthPct = Math.max(
                  14,
                  Math.round((item.count / maxMissingCount) * 100),
                );
                return (
                  <li key={item.skill}>
                    <div className="mb-1 flex items-center justify-between text-sm">
                      <span className="font-medium text-[#3b3531]">{item.skill}</span>
                      <span className="text-xs text-[#8a827b]">
                        {item.count} {item.count === 1 ? "role" : "roles"}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#f4efeb]">
                      <div
                        className="h-full rounded-full bg-[#df6573]"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-[#f1ebe6] pt-4 text-xs text-[#7f7872]">
            <span className="font-semibold text-[#4e4640]">Profile:</span>
            <span>{candidate.degree || "Add degree"}</span>
            {candidate.graduationYear ? <span>· {candidate.graduationYear} batch</span> : null}
            <span>· {candidate.skills.length} skills listed</span>
          </div>
        </section>

        <section className="rounded-2xl border border-[#eee5df] bg-white p-5 shadow-[0_10px_28px_rgb(91_72_61_/_4%)]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-serif text-xl text-[#292725]">Recent saved roles</h2>
              <p className="mt-0.5 text-xs text-[#8a827b]">
                Jump straight into outreach drafts and status tracking.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("saved")}
              className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-[#c84e5d] hover:underline"
            >
              <span>View all</span>
              <Icon name="arrow" className="h-3.5 w-3.5" />
            </button>
          </div>

          {stats.recentSaved.length === 0 ? (
            <div className="mt-5 rounded-xl border border-dashed border-[#e8dfd8] bg-[#fbf9f6] p-5 text-center">
              <p className="text-sm font-medium text-[#4a433e]">
                You haven&apos;t saved any jobs yet
              </p>
              <p className="mt-1 text-xs text-[#8a827b]">
                Swipe right on strong matches in Discover to start tracking them here.
              </p>
              <button
                type="button"
                onClick={() => onNavigate("discover")}
                className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#fff0ed] px-3.5 py-2 text-xs font-semibold text-[#c84e5d] transition hover:bg-[#fae2dd]"
              >
                <span>Open Discover feed</span>
                <Icon name="arrow" className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <ul className="mt-4 space-y-2.5">
              {stats.recentSaved.map((saved) => {
                const statusMeta = SAVED_STATUS_META[saved.status];
                const scoreTone = getScoreTone(saved.job.insight.matchScore);
                return (
                  <li key={saved.id}>
                    <button
                      type="button"
                      onClick={() => onNavigate("saved")}
                      className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-[#efe7e1] bg-[#fffdfc] p-3 text-left transition hover:border-[#e6c8c3] hover:bg-[#fff8f6]"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#292725]">
                          {saved.job.title}
                        </p>
                        <p className="truncate text-xs text-[#817972]">
                          {saved.job.company} · {WORK_MODE_LABELS[saved.job.workMode]} ·{" "}
                          {saved.job.salaryText}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${scoreTone.pillClass}`}
                        >
                          {saved.job.insight.matchScore}%
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.label}
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}