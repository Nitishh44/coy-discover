"use client";

import { useState, type FormEvent } from "react";
import { Icon } from "@/app/components/Icon";
import type { CandidateProfileDTO } from "@/lib/roleswipe/types";
import { ProfileMediaCard } from "./ProfileMediaCard";
import { parseCommaList } from "./ui-helpers";

export type UpdateProfilePayload = {
  fullName: string;
  degree: string;
  graduationYear: number | null;
  targetRoles: string[];
  skills: string[];
  preferredCities: string[];
  openToRemote: boolean;
  resumeText: string;
};

type ProfileViewProps = {
  candidate: CandidateProfileDTO;
  onSave: (payload: UpdateProfilePayload) => Promise<boolean>;
  onCandidateUpdated: (
    candidate: CandidateProfileDTO,
    refreshScores: boolean,
  ) => void | Promise<void>;
  onToast: (message: string, tone?: "success" | "error" | "info") => void;
  onGoToAts: () => void;
  authEmail?: string | null;
  authBusy?: boolean;
  onOpenAuth?: (mode: "login" | "signup") => void;
  onLogout?: () => void;
};

function joinList(items: string[]): string {
  return items.join(", ");
}

function ProfileDetailsForm({
  candidate,
  onSave,
}: {
  candidate: CandidateProfileDTO;
  onSave: (payload: UpdateProfilePayload) => Promise<boolean>;
}) {
  const [fullName, setFullName] = useState(candidate.fullName);
  const [degree, setDegree] = useState(candidate.degree);
  const [graduationYearText, setGraduationYearText] = useState(
    candidate.graduationYear === null ? "" : String(candidate.graduationYear),
  );
  const [targetRolesText, setTargetRolesText] = useState(
    joinList(candidate.targetRoles),
  );
  const [skillsText, setSkillsText] = useState(joinList(candidate.skills));
  const [preferredCitiesText, setPreferredCitiesText] = useState(
    joinList(candidate.preferredCities),
  );
  const [openToRemote, setOpenToRemote] = useState(candidate.openToRemote);
  const [resumeText, setResumeText] = useState(candidate.resumeText);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const parsedSkills = parseCommaList(skillsText);
  const parsedRoles = parseCommaList(targetRolesText);

  const initialYearText =
    candidate.graduationYear === null ? "" : String(candidate.graduationYear);

  const isDirty =
    fullName !== candidate.fullName ||
    degree !== candidate.degree ||
    graduationYearText !== initialYearText ||
    targetRolesText !== joinList(candidate.targetRoles) ||
    skillsText !== joinList(candidate.skills) ||
    preferredCitiesText !== joinList(candidate.preferredCities) ||
    openToRemote !== candidate.openToRemote ||
    resumeText !== candidate.resumeText;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSavedNotice(null);

    const trimmedYear = graduationYearText.trim();
    let graduationYear: number | null = null;
    if (trimmedYear.length > 0) {
      const parsed = Number(trimmedYear);
      if (!Number.isInteger(parsed) || parsed < 2015 || parsed > 2032) {
        setError("Graduation year must be a whole year between 2015 and 2032.");
        return;
      }
      graduationYear = parsed;
    }

    setSaving(true);
    const ok = await onSave({
      fullName:
        fullName.trim() || (candidate.isGuest ? "Guest Candidate" : "Candidate"),
      degree: degree.trim(),
      graduationYear,
      targetRoles: parseCommaList(targetRolesText),
      skills: parseCommaList(skillsText),
      preferredCities: parseCommaList(preferredCitiesText),
      openToRemote,
      resumeText: resumeText.trim(),
    });
    setSaving(false);

    if (ok) {
      setSavedNotice("Profile saved. Match scores will refresh automatically.");
    } else {
      setError("Could not save profile changes. Please try again.");
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-5 rounded-3xl border border-[#eee5df] bg-white p-5 shadow-[0_12px_30px_rgb(91_72_61_/_4%)] sm:p-6"
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label
            htmlFor="rs-fullname"
            className="mb-1.5 block text-xs font-semibold text-[#4e4640]"
          >
            Full name
          </label>
          <input
            id="rs-fullname"
            type="text"
            maxLength={80}
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
            placeholder="Your name for referral pitches"
            className="w-full rounded-xl border border-[#e7ddd6] bg-[#fbf9f6] px-3 py-2.5 text-sm text-[#292725] placeholder:text-[#9c948d] focus:border-[#df6573] focus:bg-white focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="rs-degree"
            className="mb-1.5 block text-xs font-semibold text-[#4e4640]"
          >
            Degree / branch
          </label>
          <input
            id="rs-degree"
            type="text"
            maxLength={80}
            value={degree}
            onChange={(event) => setDegree(event.target.value)}
            placeholder="e.g. BCA (IT), B.Tech CS"
            className="w-full rounded-xl border border-[#e7ddd6] bg-[#fbf9f6] px-3 py-2.5 text-sm text-[#292725] placeholder:text-[#9c948d] focus:border-[#df6573] focus:bg-white focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="rs-gradyear"
            className="mb-1.5 block text-xs font-semibold text-[#4e4640]"
          >
            Graduation year
          </label>
          <input
            id="rs-gradyear"
            type="number"
            min={2015}
            max={2032}
            value={graduationYearText}
            onChange={(event) => setGraduationYearText(event.target.value)}
            placeholder="e.g. 2027"
            className="w-full rounded-xl border border-[#e7ddd6] bg-[#fbf9f6] px-3 py-2.5 text-sm text-[#292725] placeholder:text-[#9c948d] focus:border-[#df6573] focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div>
          <label
            htmlFor="rs-roles"
            className="mb-1.5 block text-xs font-semibold text-[#4e4640]"
          >
            Target roles (comma-separated)
          </label>
          <input
            id="rs-roles"
            type="text"
            value={targetRolesText}
            onChange={(event) => setTargetRolesText(event.target.value)}
            placeholder="Full Stack Developer, Frontend Developer, SDE"
            className="w-full rounded-xl border border-[#e7ddd6] bg-[#fbf9f6] px-3 py-2.5 text-sm text-[#292725] placeholder:text-[#9c948d] focus:border-[#df6573] focus:bg-white focus:outline-none"
          />
          {parsedRoles.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {parsedRoles.slice(0, 8).map((role) => (
                <span
                  key={role}
                  className="rounded-full border border-[#ede2db] bg-[#fbf9f6] px-2.5 py-0.5 text-[11px] font-medium text-[#5c534d]"
                >
                  {role}
                </span>
              ))}
            </div>
          ) : null}
        </div>

        <div>
          <label
            htmlFor="rs-cities"
            className="mb-1.5 block text-xs font-semibold text-[#4e4640]"
          >
            Preferred cities (comma-separated)
          </label>
          <input
            id="rs-cities"
            type="text"
            value={preferredCitiesText}
            onChange={(event) => setPreferredCitiesText(event.target.value)}
            placeholder="Bengaluru, Pune, Hyderabad, Noida"
            className="w-full rounded-xl border border-[#e7ddd6] bg-[#fbf9f6] px-3 py-2.5 text-sm text-[#292725] placeholder:text-[#9c948d] focus:border-[#df6573] focus:bg-white focus:outline-none"
          />
          <label className="mt-2.5 inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#524943]">
            <input
              type="checkbox"
              checked={openToRemote}
              onChange={(event) => setOpenToRemote(event.target.checked)}
              className="h-4 w-4 rounded border-[#d8cbc3] accent-[#df6573]"
            />
            <span>Prioritize remote and hybrid opportunities</span>
          </label>
        </div>
      </div>

      <div>
        <label
          htmlFor="rs-skills"
          className="mb-1.5 block text-xs font-semibold text-[#4e4640]"
        >
          Skills (comma-separated)
        </label>
        <textarea
          id="rs-skills"
          rows={2}
          value={skillsText}
          onChange={(event) => setSkillsText(event.target.value)}
          placeholder="JavaScript, TypeScript, React, Next.js, Node.js, SQL, Java, DSA"
          className="w-full rounded-xl border border-[#e7ddd6] bg-[#fbf9f6] px-3 py-2.5 text-sm text-[#292725] placeholder:text-[#9c948d] focus:border-[#df6573] focus:bg-white focus:outline-none"
        />
        {parsedSkills.length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {parsedSkills.slice(0, 20).map((skill) => (
              <span
                key={skill}
                className="rounded-full border border-[#c8e7d6] bg-[#eaf7f0] px-2.5 py-0.5 text-[11px] font-medium text-[#267050]"
              >
                {skill}
              </span>
            ))}
            {parsedSkills.length > 20 ? (
              <span className="px-1.5 py-0.5 text-[11px] text-[#8a827b]">
                +{parsedSkills.length - 20} more
              </span>
            ) : null}
          </div>
        ) : null}
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <label
            htmlFor="rs-resume"
            className="text-xs font-semibold text-[#4e4640]"
          >
            Resume summary / raw text
          </label>
          <span className="text-[11px] text-[#928981]">
            {resumeText.length} / 12,000 chars
          </span>
        </div>
        <textarea
          id="rs-resume"
          rows={6}
          maxLength={12000}
          value={resumeText}
          onChange={(event) => setResumeText(event.target.value)}
          placeholder="Paste your plain-text resume bullets, projects, internships, and tech stack. Matching automatically picks up skills mentioned here too."
          className="w-full rounded-xl border border-[#e7ddd6] bg-[#fbf9f6] p-3 text-sm leading-relaxed text-[#292725] placeholder:text-[#9c948d] focus:border-[#df6573] focus:bg-white focus:outline-none"
        />
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-xl border border-[#f4cbd2] bg-[#fff4f6] px-3.5 py-2.5 text-xs font-medium text-[#b43647]"
        >
          {error}
        </p>
      ) : null}

      {savedNotice ? (
        <p
          role="status"
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#c8e7d6] bg-[#eaf7f0] px-3.5 py-2.5 text-xs font-medium text-[#267050]"
        >
          <Icon name="check" className="h-3.5 w-3.5" />
          <span>{savedNotice}</span>
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#f2eae4] pt-4">
        <p className="text-xs text-[#8a827b]">
          Engine: <span className="font-semibold text-[#5a514a]">rule-v1</span> ·
          Aliases like &ldquo;reactjs&rdquo; and &ldquo;postgres&rdquo; normalize automatically.
        </p>

        <button
          type="submit"
          disabled={saving || !isDirty}
          className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#df6573] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#c84e5d] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Icon name="check" className="h-4 w-4" />
          <span>{saving ? "Saving…" : "Save & rescore roles"}</span>
        </button>
      </div>
    </form>
  );
}

export function ProfileView({
  candidate,
  onSave,
  onCandidateUpdated,
  onToast,
  onGoToAts,
  authEmail,
  authBusy = false,
  onOpenAuth,
  onLogout,
}: ProfileViewProps) {
  const formKey = `${candidate.id}:${candidate.resumeHash}:${candidate.fullName}`;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.16em] text-[#b47b76] uppercase">
            Candidate Profile
          </p>
          <h1 className="mt-1 font-serif text-3xl tracking-tight text-[#292725] sm:text-4xl">
            Resume &amp; preferences
          </h1>
          <p className="mt-1 max-w-xl text-sm text-[#7f7872]">
            RoleSwipe scores every opening against your listed skills and resume text.
            Editing these clears stale cached scores so your feed updates immediately.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <span
            className={`rounded-xl border px-3.5 py-2 text-xs font-semibold ${
              candidate.isGuest
                ? "border-[#eee5df] bg-white text-[#6a625c]"
                : "border-[#c8e7d6] bg-[#eaf7f0] text-[#267050]"
            }`}
          >
            {candidate.isGuest
              ? "Guest demo session"
              : authEmail
                ? `Signed in · ${authEmail}`
                : "Signed-in account"}
          </span>
          {candidate.isGuest && onOpenAuth ? (
            <button
              type="button"
              onClick={() => onOpenAuth("login")}
              className="cursor-pointer rounded-xl bg-[#df6573] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#c84e5d]"
            >
              Sign in / Sync
            </button>
          ) : null}
          {!candidate.isGuest && onLogout ? (
            <button
              type="button"
              disabled={authBusy}
              onClick={onLogout}
              className="cursor-pointer rounded-xl border border-[#e3d7ce] bg-white px-3.5 py-2 text-xs font-semibold text-[#3f3935] transition hover:bg-[#f6f1ec] disabled:opacity-60"
            >
              {authBusy ? "Signing out..." : "Sign out"}
            </button>
          ) : null}
        </div>
      </div>

      <ProfileMediaCard
        candidate={candidate}
        onCandidateUpdated={onCandidateUpdated}
        onToast={onToast}
        onGoToAts={onGoToAts}
      />

      <ProfileDetailsForm
        key={formKey}
        candidate={candidate}
        onSave={onSave}
      />
    </div>
  );
}