"use client";

import { useEffect, useState } from "react";

interface CompanyProfileViewProps {
  email: string;
  onSignOut: () => void;
}

export function CompanyProfileView({
  email,
  onSignOut,
}: CompanyProfileViewProps) {
  const [companyName, setCompanyName] = useState("");
  const [website, setWebsite] = useState("");
  const [tagline, setTagline] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    let active = true;

    async function loadProfile() {
      setIsLoading(true);
      setErrorMsg("");
      try {
        const res = await fetch("/api/roleswipe/company/profile", {
          cache: "no-store",
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Failed to load company profile.");
        }
        if (active && data.profile) {
          setCompanyName(data.profile.companyName ?? "");
          setWebsite(data.profile.website ?? "");
          setTagline(data.profile.tagline ?? "");
        }
      } catch (err) {
        if (active) {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : "Could not load company profile.",
          );
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    loadProfile();
    return () => {
      active = false;
    };
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSavedMsg("");
    setErrorMsg("");

    if (!companyName.trim()) {
      setErrorMsg("Company name is required.");
      return;
    }

    setIsSaving(true);
    try {
      const res = await fetch("/api/roleswipe/company/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyName: companyName.trim(),
          website: website.trim(),
          tagline: tagline.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save company profile.");
      }

      if (data.profile) {
        setCompanyName(data.profile.companyName ?? "");
        setWebsite(data.profile.website ?? "");
        setTagline(data.profile.tagline ?? "");
      }
      setSavedMsg("Company profile saved to database!");
      setTimeout(() => setSavedMsg(""), 3000);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not save company profile.",
      );
    } finally {
      setIsSaving(false);
    }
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
        {isLoading ? (
          <p className="text-sm text-[#7f7872]">Loading company profile...</p>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#7f7872]">
                  Company name *
                </label>
                <input
                  type="text"
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="e.g. RoleSwipe Labs"
                  className="w-full rounded-xl border border-[#e5dcd5] px-3.5 py-2.5 text-sm outline-none focus:border-[#b47b76]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#7f7872]">
                  Company website
                </label>
                <input
                  type="text"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  placeholder="https://yourcompany.com"
                  className="w-full rounded-xl border border-[#e5dcd5] px-3.5 py-2.5 text-sm outline-none focus:border-[#b47b76]"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#7f7872]">
                Tagline / about company
              </label>
              <textarea
                rows={4}
                maxLength={240}
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                placeholder="Briefly describe what your company builds and the team culture..."
                className="w-full rounded-xl border border-[#e5dcd5] px-3.5 py-2.5 text-sm outline-none focus:border-[#b47b76]"
              />
              <p className="mt-1 text-right text-[11px] text-[#7f7872]">
                {tagline.length}/240
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={isSaving}
                className="rounded-xl bg-[#292725] px-5 py-2.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
              >
                {isSaving ? "Saving..." : "Save company profile"}
              </button>
              {savedMsg && (
                <span className="text-xs font-medium text-emerald-700">
                  {savedMsg}
                </span>
              )}
              {errorMsg && (
                <span className="text-xs font-medium text-red-600">
                  {errorMsg}
                </span>
              )}
            </div>
          </>
        )}
      </form>
    </div>
  );
}