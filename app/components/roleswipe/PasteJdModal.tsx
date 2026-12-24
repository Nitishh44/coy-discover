"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Icon } from "@/app/components/Icon";
import type { WorkMode } from "@/lib/roleswipe/types";
import { parseCommaList } from "./ui-helpers";

export type CreatePastedJobPayload = {
  title: string;
  company: string;
  location: string;
  workMode: WorkMode;
  salaryText: string;
  experienceLabel: string;
  applyUrl: string;
  requiredSkills: string[];
  description: string;
};

type PasteJdModalProps = {
  onClose: () => void;
  onSubmit: (payload: CreatePastedJobPayload) => Promise<string | null>;
};

export function PasteJdModal({ onClose, onSubmit }: PasteJdModalProps) {
  const [title, setTitle] = useState("");
  const [company, setCompany] = useState("");
  const [location, setLocation] = useState("India");
  const [workMode, setWorkMode] = useState<WorkMode>("REMOTE");
  const [salaryText, setSalaryText] = useState("");
  const [experienceLabel, setExperienceLabel] = useState("Fresher / 0-1 yr");
  const [applyUrl, setApplyUrl] = useState("");
  const [skillsText, setSkillsText] = useState("");
  const [description, setDescription] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !submitting) {
        onClose();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, submitting]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const cleanedTitle = title.trim();
    const cleanedCompany = company.trim();
    const cleanedDescription = description.trim();
    const cleanedUrl = applyUrl.trim();

    if (!cleanedTitle || !cleanedCompany) {
      setError("Please enter both job title and company name.");
      return;
    }
    if (cleanedDescription.length < 20) {
      setError("Paste at least 20 characters of the job description.");
      return;
    }
    if (
      cleanedUrl.length > 0 &&
      !cleanedUrl.startsWith("https://") &&
      !cleanedUrl.startsWith("http://")
    ) {
      setError("Apply URL must start with http:// or https://.");
      return;
    }

    setSubmitting(true);
    const serverError = await onSubmit({
      title: cleanedTitle,
      company: cleanedCompany,
      location: location.trim() || "India",
      workMode,
      salaryText: salaryText.trim() || "Not disclosed",
      experienceLabel: experienceLabel.trim() || "Not specified",
      applyUrl: cleanedUrl,
      requiredSkills: parseCommaList(skillsText),
      description: cleanedDescription,
    });
    setSubmitting(false);

    if (serverError) {
      setError(serverError);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="paste-jd-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !submitting) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#261f1c]/65 p-4 backdrop-blur-sm"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-[#eee5df] bg-white p-5 shadow-[0_28px_80px_rgb(38_31_28_/_24%)] sm:p-6">
        <div className="flex items-start justify-between gap-4 border-b border-[#f2eae4] pb-4">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.16em] text-[#b47b76] uppercase">
              Instant Match Check
            </p>
            <h2
              id="paste-jd-title"
              className="mt-1 font-serif text-2xl text-[#292725] sm:text-3xl"
            >
              Paste a job description
            </h2>
            <p className="mt-1 text-xs text-[#7f7872]">
              Skills and hidden 2+ year requirements are extracted automatically and
              added to your Discover deck.
            </p>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close paste JD modal"
            className="cursor-pointer rounded-xl border border-[#e9e0d9] p-2 text-[#6f665f] transition hover:border-[#df6573] hover:bg-[#fff4f6] hover:text-[#c84e5d] disabled:opacity-50"
          >
            <Icon name="close" className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="jd-title"
                className="mb-1 block text-xs font-semibold text-[#4e4640]"
              >
                Job title *
              </label>
              <input
                id="jd-title"
                type="text"
                required
                maxLength={120}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="e.g. Junior Full Stack Developer"
                className="w-full rounded-xl border border-[#e7ddd6] bg-[#fbf9f6] px-3 py-2 text-sm text-[#292725] placeholder:text-[#9c948d] focus:border-[#df6573] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="jd-company"
                className="mb-1 block text-xs font-semibold text-[#4e4640]"
              >
                Company *
              </label>
              <input
                id="jd-company"
                type="text"
                required
                maxLength={100}
                value={company}
                onChange={(event) => setCompany(event.target.value)}
                placeholder="e.g. Acme Labs"
                className="w-full rounded-xl border border-[#e7ddd6] bg-[#fbf9f6] px-3 py-2 text-sm text-[#292725] placeholder:text-[#9c948d] focus:border-[#df6573] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
            <div>
              <label
                htmlFor="jd-location"
                className="mb-1 block text-xs font-semibold text-[#4e4640]"
              >
                Location
              </label>
              <input
                id="jd-location"
                type="text"
                maxLength={100}
                value={location}
                onChange={(event) => setLocation(event.target.value)}
                placeholder="Remote, India"
                className="w-full rounded-xl border border-[#e7ddd6] bg-[#fbf9f6] px-3 py-2 text-sm text-[#292725] placeholder:text-[#9c948d] focus:border-[#df6573] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="jd-mode"
                className="mb-1 block text-xs font-semibold text-[#4e4640]"
              >
                Work mode
              </label>
              <select
                id="jd-mode"
                value={workMode}
                onChange={(event) => setWorkMode(event.target.value as WorkMode)}
                className="w-full cursor-pointer rounded-xl border border-[#e7ddd6] bg-[#fbf9f6] px-3 py-2 text-sm text-[#292725] focus:border-[#df6573] focus:bg-white focus:outline-none"
              >
                <option value="REMOTE">Remote</option>
                <option value="HYBRID">Hybrid</option>
                <option value="ONSITE">On-site</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="jd-salary"
                className="mb-1 block text-xs font-semibold text-[#4e4640]"
              >
                Salary / CTC
              </label>
              <input
                id="jd-salary"
                type="text"
                maxLength={60}
                value={salaryText}
                onChange={(event) => setSalaryText(event.target.value)}
                placeholder="e.g. 4.5 - 6 LPA"
                className="w-full rounded-xl border border-[#e7ddd6] bg-[#fbf9f6] px-3 py-2 text-sm text-[#292725] placeholder:text-[#9c948d] focus:border-[#df6573] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="jd-exp"
                className="mb-1 block text-xs font-semibold text-[#4e4640]"
              >
                Listed experience label
              </label>
              <input
                id="jd-exp"
                type="text"
                maxLength={60}
                value={experienceLabel}
                onChange={(event) => setExperienceLabel(event.target.value)}
                placeholder="e.g. Entry level / 0-1 yr"
                className="w-full rounded-xl border border-[#e7ddd6] bg-[#fbf9f6] px-3 py-2 text-sm text-[#292725] placeholder:text-[#9c948d] focus:border-[#df6573] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="jd-url"
                className="mb-1 block text-xs font-semibold text-[#4e4640]"
              >
                Apply URL (optional)
              </label>
              <input
                id="jd-url"
                type="url"
                value={applyUrl}
                onChange={(event) => setApplyUrl(event.target.value)}
                placeholder="https://company.com/careers/..."
                className="w-full rounded-xl border border-[#e7ddd6] bg-[#fbf9f6] px-3 py-2 text-sm text-[#292725] placeholder:text-[#9c948d] focus:border-[#df6573] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="jd-skills"
              className="mb-1 block text-xs font-semibold text-[#4e4640]"
            >
              Extra required skills (optional, comma-separated)
            </label>
            <input
              id="jd-skills"
              type="text"
              value={skillsText}
              onChange={(event) => setSkillsText(event.target.value)}
              placeholder="Auto-extracted from JD below; add any missed ones here"
              className="w-full rounded-xl border border-[#e7ddd6] bg-[#fbf9f6] px-3 py-2 text-sm text-[#292725] placeholder:text-[#9c948d] focus:border-[#df6573] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="jd-desc"
              className="mb-1 block text-xs font-semibold text-[#4e4640]"
            >
              Job description *
            </label>
            <textarea
              id="jd-desc"
              rows={5}
              required
              maxLength={10000}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Paste the full requirements and responsibilities here (minimum 20 characters)..."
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

          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[#f2eae4] pt-4">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="cursor-pointer rounded-xl border border-[#e7ddd6] bg-white px-4 py-2 text-sm font-semibold text-[#665d56] transition hover:bg-[#f7f3ef] disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#df6573] px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-[#c84e5d] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Icon name="sparkles" className="h-4 w-4" />
              <span>{submitting ? "Scoring…" : "Score & add to feed"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}