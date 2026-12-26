"use client";

import { useState } from "react";

interface CompanyProfileViewProps {
  email: string;
  onSignOut: () => void;
}

export function CompanyProfileView({
  email,
  onSignOut,
}: CompanyProfileViewProps) {
  const [companyName, setCompanyName] = useState("");
  const [recruiterName, setRecruiterName] = useState("");
  const [website, setWebsite] = useState("");
  const [location, setLocation] = useState("");
  const [industry, setIndustry] = useState("");
  const [companySize, setCompanySize] = useState("11-50");
  const [about, setAbout] = useState("");
  const [savedMsg, setSavedMsg] = useState("");

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSavedMsg("Company profile saved locally. API connect karne ke liye ready hai!");
    setTimeout(() => setSavedMsg(""), 3000);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.16em] text-[#b47b76] uppercase">
            Company Profile
          </p>
          <h1 className="mt-1 font-serif text-3xl tracking-tight text-[#292725] sm:text-4xl">
            Hiring &amp; brand settings
          </h1>
          <p className="mt-1 max-w-xl text-sm text-[#7f7872]">
            Candidates see these details on every job opening you post on RoleSwipe.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <span className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700">
            Recruiter · {email}
          </span>
          <button
            type="button"
            onClick={onSignOut}
            className="rounded-xl border border-[#e5dcd5] bg-white px-4 py-2 text-xs font-semibold text-[#292725] hover:bg-[#faf6f3]"
          >
            Sign out
          </button>
        </div>
      </div>

      <form
        onSubmit={handleSave}
        className="space-y-5 rounded-2xl border border-[#eee5df] bg-white p-6"
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#7f7872]">
              Company name
            </label>
            <input
              type="text"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="e.g. RoleSwipe Labs"
              className="w-full rounded-xl border border-[#e5dcd5] px-3.5 py-2.5 text-sm outline-none focus:border-[#b47b76]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#7f7872]">
              Recruiter / hiring manager name
            </label>
            <input
              type="text"
              value={recruiterName}
              onChange={(e) => setRecruiterName(e.target.value)}
              placeholder="e.g. Nitish Gupta"
              className="w-full rounded-xl border border-[#e5dcd5] px-3.5 py-2.5 text-sm outline-none focus:border-[#b47b76]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#7f7872]">
              Company website
            </label>
            <input
              type="url"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              placeholder="https://yourcompany.com"
              className="w-full rounded-xl border border-[#e5dcd5] px-3.5 py-2.5 text-sm outline-none focus:border-[#b47b76]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#7f7872]">
              HQ city
            </label>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g. Bengaluru, Pune"
              className="w-full rounded-xl border border-[#e5dcd5] px-3.5 py-2.5 text-sm outline-none focus:border-[#b47b76]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#7f7872]">
              Industry
            </label>
            <input
              type="text"
              value={industry}
              onChange={(e) => setIndustry(e.target.value)}
              placeholder="e.g. SaaS, FinTech, EdTech"
              className="w-full rounded-xl border border-[#e5dcd5] px-3.5 py-2.5 text-sm outline-none focus:border-[#b47b76]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#7f7872]">
              Company size
            </label>
            <select
              value={companySize}
              onChange={(e) => setCompanySize(e.target.value)}
              className="w-full rounded-xl border border-[#e5dcd5] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#b47b76]"
            >
              <option value="1-10">1-10 employees</option>
              <option value="11-50">11-50 employees</option>
              <option value="51-200">51-200 employees</option>
              <option value="200+">200+ employees</option>
            </select>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-[#7f7872]">
            About company
          </label>
          <textarea
            rows={4}
            value={about}
            onChange={(e) => setAbout(e.target.value)}
            placeholder="Briefly describe what your company builds and the team culture..."
            className="w-full rounded-xl border border-[#e5dcd5] px-3.5 py-2.5 text-sm outline-none focus:border-[#b47b76]"
          />
        </div>

        <div className="flex items-center gap-3">
          <button
            type="submit"
            className="rounded-xl bg-[#292725] px-5 py-2.5 text-sm font-medium text-white hover:opacity-90"
          >
            Save company profile
          </button>
          {savedMsg && (
            <span className="text-xs font-medium text-emerald-700">
              {savedMsg}
            </span>
          )}
        </div>
      </form>
    </div>
  );
}