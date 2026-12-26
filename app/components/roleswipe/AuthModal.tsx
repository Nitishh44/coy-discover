"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Icon } from "@/app/components/Icon";
import { readApiError } from "./ui-helpers";

export type AuthMode = "login" | "signup";

export type ClientAuthUser = {
  id: string;
  email: string;
  role: "CANDIDATE" | "COMPANY";
  companyName?: string | null;
  createdAt: string;
};

type AuthModalProps = {
  initialMode: AuthMode;
  onClose: () => void;
  onSuccess: (
    user: ClientAuthUser,
    mergedGuestData: boolean,
    mode: AuthMode,
  ) => void;
};

const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;

function EyeIcon({ open }: { open: boolean }) {
  if (open) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-4 w-4"
        aria-hidden="true"
      >
        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
        <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
        <line x1="1" y1="1" x2="23" y2="23" />
      </svg>
    );
  }
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4"
      aria-hidden="true"
    >
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export function AuthModal({
  initialMode,
  onClose,
  onSuccess,
}: AuthModalProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [accountRole, setAccountRole] = useState<"CANDIDATE" | "COMPANY">(
    "CANDIDATE",
  );
  const [companyName, setCompanyName] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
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

  function switchMode(nextMode: AuthMode) {
    if (submitting || nextMode === mode) return;
    setMode(nextMode);
    setConfirmPassword("");
    setShowPassword(false);
    setShowConfirmPassword(false);
    setOtp("");
    setOtpSent(false);
    setError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const cleanedEmail = email.trim().toLowerCase();
    const cleanedName = fullName.trim();

    if (!cleanedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanedEmail)) {
      setError("Please enter a valid email address.");
      return;
    }

    if (mode === "signup") {
      if (
        password.length < MIN_PASSWORD_LENGTH ||
        password.length > MAX_PASSWORD_LENGTH
      ) {
        setError(
          `Password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters.`,
        );
        return;
      }
      if (password !== confirmPassword) {
        setError("Passwords do not match.");
        return;
      }
    } else if (!password) {
      setError("Please enter your password.");
      return;
    }

    // Step 1 of signup: send OTP
    if (mode === "signup" && !otpSent) {
      setSubmitting(true);
      try {
        const otpRes = await fetch("/api/auth/send-otp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: cleanedEmail }),
        });
        if (!otpRes.ok) {
          setError(
            await readApiError(otpRes, "Could not send verification code."),
          );
          return;
        }
        setOtpSent(true);
      } catch {
        setError("Network error. Please try again.");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Step 2 of signup: verify OTP format
    if (mode === "signup" && !/^\d{6}$/.test(otp.trim())) {
      setError("Please enter the 6-digit verification code.");
      return;
    }

    setSubmitting(true);
    try {
      const endpoint =
        mode === "signup" ? "/api/auth/signup" : "/api/auth/login";
      const cleanedCompanyName = companyName.trim();
      const payload =
        mode === "signup"
          ? {
              email: cleanedEmail,
              password,
              otp: otp.trim(),
              role: accountRole,
              ...(cleanedName ? { fullName: cleanedName } : {}),
              ...(accountRole === "COMPANY" && cleanedCompanyName
                ? { companyName: cleanedCompanyName }
                : {}),
            }
          : { email: cleanedEmail, password };

      const response = await fetch(endpoint, {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        setError(
          await readApiError(
            response,
            mode === "signup"
              ? "Could not create your account."
              : "Could not sign you in.",
          ),
        );
        return;
      }

      const data = (await response.json()) as {
        user: ClientAuthUser;
        mergedGuestData?: boolean;
      };
      onSuccess(data.user, Boolean(data.mergedGuestData), mode);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !submitting) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#261f1c]/65 p-4 backdrop-blur-sm"
    >
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-[#eee5df] bg-white p-5 shadow-[0_28px_80px_rgb(38_31_28_/_24%)] sm:p-6">
        <div className="flex items-start justify-between gap-4 border-b border-[#f2eae4] pb-4">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.16em] text-[#b47b76] uppercase">
              RoleSwipe Account
            </p>
            <h2
              id="auth-modal-title"
              className="mt-1 font-serif text-2xl text-[#292725] sm:text-3xl"
            >
              {mode === "signup" ? "Create your account" : "Welcome back"}
            </h2>
            <p className="mt-1 text-xs text-[#7f7872]">
              Your guest swipes, saved roles, and resume preferences will sync
              into your account.
            </p>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close auth modal"
            className="cursor-pointer rounded-xl border border-[#e9e0d9] p-2 text-[#6f665f] transition hover:border-[#df6573] hover:bg-[#fff4f6] hover:text-[#c84e5d] disabled:opacity-50"
          >
            <Icon name="close" className="h-4 w-4" />
          </button>
        </div>

        <div
          role="tablist"
          aria-label="Authentication mode"
          className="mt-4 grid grid-cols-2 gap-1 rounded-xl border border-[#ece4dd] bg-[#fbf9f6] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "login"}
            disabled={submitting}
            onClick={() => switchMode("login")}
            className={`cursor-pointer rounded-lg py-2 text-xs font-semibold transition ${
              mode === "login"
                ? "bg-white text-[#292725] shadow-sm"
                : "text-[#7f7872] hover:text-[#292725]"
            }`}
          >
            Sign in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "signup"}
            disabled={submitting}
            onClick={() => switchMode("signup")}
            className={`cursor-pointer rounded-lg py-2 text-xs font-semibold transition ${
              mode === "signup"
                ? "bg-white text-[#292725] shadow-sm"
                : "text-[#7f7872] hover:text-[#292725]"
            }`}
          >
            Create account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5" noValidate>
          {mode === "signup" ? (
            <>
              <div>
                <p className="mb-1.5 text-xs font-semibold text-[#4e4640]">
                  I am joining as
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={submitting || otpSent}
                    onClick={() => setAccountRole("CANDIDATE")}
                    className={`cursor-pointer rounded-xl border px-3 py-2 text-xs font-semibold transition disabled:opacity-60 ${
                      accountRole === "CANDIDATE"
                        ? "border-[#df6573] bg-[#fff0ed] text-[#c84e5d]"
                        : "border-[#e3d7ce] bg-[#fbf9f6] text-[#6f665f] hover:border-[#dccbc4]"
                    }`}
                  >
                    Candidate
                  </button>
                  <button
                    type="button"
                    disabled={submitting || otpSent}
                    onClick={() => setAccountRole("COMPANY")}
                    className={`cursor-pointer rounded-xl border px-3 py-2 text-xs font-semibold transition disabled:opacity-60 ${
                      accountRole === "COMPANY"
                        ? "border-[#df6573] bg-[#fff0ed] text-[#c84e5d]"
                        : "border-[#e3d7ce] bg-[#fbf9f6] text-[#6f665f] hover:border-[#dccbc4]"
                    }`}
                  >
                    Company / Recruiter
                  </button>
                </div>
              </div>

              {accountRole === "COMPANY" ? (
                <div>
                  <label
                    htmlFor="auth-company-name"
                    className="mb-1 block text-xs font-semibold text-[#4e4640]"
                  >
                    Company name{" "}
                    <span className="font-normal text-[#9a9088]">(optional)</span>
                  </label>
                  <input
                    id="auth-company-name"
                    type="text"
                    maxLength={80}
                    disabled={otpSent}
                    value={companyName}
                    onChange={(event) => setCompanyName(event.target.value)}
                    placeholder="e.g. Acme Labs"
                    className="w-full rounded-xl border border-[#e3d7ce] bg-[#fbf9f6] px-3.5 py-2.5 text-sm text-[#292725] outline-none transition placeholder:text-[#a59b93] focus:border-[#df6573] focus:bg-white disabled:opacity-60"
                  />
                </div>
              ) : null}

              <div>
                <label
                  htmlFor="auth-fullname"
                  className="mb-1 block text-xs font-semibold text-[#4e4640]"
                >
                  Full name{" "}
                  <span className="font-normal text-[#9a9088]">(optional)</span>
                </label>
                <input
                  id="auth-fullname"
                  type="text"
                  autoComplete="name"
                  maxLength={80}
                  disabled={otpSent}
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  placeholder="e.g. Nitish Gupta"
                  className="w-full rounded-xl border border-[#e3d7ce] bg-[#fbf9f6] px-3.5 py-2.5 text-sm text-[#292725] outline-none transition placeholder:text-[#a59b93] focus:border-[#df6573] focus:bg-white disabled:opacity-60"
                />
              </div>
            </>
          ) : null}

          <div>
            <label
              htmlFor="auth-email"
              className="mb-1 block text-xs font-semibold text-[#4e4640]"
            >
              Email address *
            </label>
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              maxLength={254}
              disabled={mode === "signup" && otpSent}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-xl border border-[#e3d7ce] bg-[#fbf9f6] px-3.5 py-2.5 text-sm text-[#292725] outline-none transition placeholder:text-[#a59b93] focus:border-[#df6573] focus:bg-white disabled:opacity-60"
            />
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="mb-1 block text-xs font-semibold text-[#4e4640]"
            >
              Password *
            </label>
            <div className="relative">
              <input
                id="auth-password"
                type={showPassword ? "text" : "password"}
                required
                autoComplete={
                  mode === "signup" ? "new-password" : "current-password"
                }
                minLength={mode === "signup" ? MIN_PASSWORD_LENGTH : 1}
                maxLength={MAX_PASSWORD_LENGTH}
                disabled={mode === "signup" && otpSent}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={
                  mode === "signup"
                    ? "At least 8 characters"
                    : "Enter your password"
                }
                className="w-full rounded-xl border border-[#e3d7ce] bg-[#fbf9f6] py-2.5 pr-10 pl-3.5 text-sm text-[#292725] outline-none transition placeholder:text-[#a59b93] focus:border-[#df6573] focus:bg-white disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute inset-y-0 right-0 flex cursor-pointer items-center px-3 text-[#8a827b] transition hover:text-[#292725]"
              >
                <EyeIcon open={showPassword} />
              </button>
            </div>
          </div>

          {mode === "signup" ? (
            <div>
              <label
                htmlFor="auth-confirm-password"
                className="mb-1 block text-xs font-semibold text-[#4e4640]"
              >
                Confirm password *
              </label>
              <div className="relative">
                <input
                  id="auth-confirm-password"
                  type={showConfirmPassword ? "text" : "password"}
                  required
                  autoComplete="new-password"
                  minLength={MIN_PASSWORD_LENGTH}
                  maxLength={MAX_PASSWORD_LENGTH}
                  disabled={otpSent}
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  placeholder="Re-enter your password"
                  className={`w-full rounded-xl border bg-[#fbf9f6] py-2.5 pr-10 pl-3.5 text-sm text-[#292725] outline-none transition placeholder:text-[#a59b93] focus:bg-white disabled:opacity-60 ${
                    confirmPassword && confirmPassword !== password
                      ? "border-[#df6573] focus:border-[#b43647]"
                      : "border-[#e3d7ce] focus:border-[#df6573]"
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={
                    showConfirmPassword
                      ? "Hide confirm password"
                      : "Show confirm password"
                  }
                  className="absolute inset-y-0 right-0 flex cursor-pointer items-center px-3 text-[#8a827b] transition hover:text-[#292725]"
                >
                  <EyeIcon open={showConfirmPassword} />
                </button>
              </div>
              {confirmPassword && confirmPassword !== password ? (
                <p className="mt-1 text-[11px] font-medium text-[#b43647]">
                  Passwords do not match
                </p>
              ) : null}
            </div>
          ) : null}

          {mode === "signup" && otpSent ? (
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label
                  htmlFor="auth-otp"
                  className="block text-xs font-semibold text-[#4e4640]"
                >
                  6-digit email verification code *
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setOtpSent(false);
                    setOtp("");
                    setError(null);
                  }}
                  className="cursor-pointer text-[11px] font-semibold text-[#c84e5d] hover:underline"
                >
                  Change email
                </button>
              </div>
              <input
                id="auth-otp"
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={otp}
                onChange={(event) =>
                  setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))
                }
                placeholder="Enter 6-digit code"
                className="w-full rounded-xl border border-[#e3d7ce] bg-[#fbf9f6] px-3.5 py-2.5 text-center font-mono text-base tracking-[0.3em] text-[#292725] outline-none transition placeholder:text-sm placeholder:tracking-normal placeholder:text-[#a59b93] focus:border-[#df6573] focus:bg-white"
              />
              <p className="mt-1 text-[11px] text-[#7f7872]">
                Code sent to <span className="font-semibold">{email}</span>
              </p>
            </div>
          ) : null}

          {error ? (
            <p
              role="alert"
              className="rounded-xl border border-[#f4cbd2] bg-[#fff4f6] px-3 py-2 text-xs font-semibold text-[#b43647]"
            >
              {error}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={submitting}
            className="mt-1 w-full cursor-pointer rounded-xl bg-[#df6573] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#c84e5d] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting
              ? mode === "signup"
                ? otpSent
                  ? "Verifying & creating..."
                  : "Sending code..."
                : "Signing in..."
              : mode === "signup"
                ? otpSent
                  ? "Verify & create account"
                  : "Send verification code"
                : "Sign in & sync"}
          </button>
        </form>
      </div>
    </div>
  );
}