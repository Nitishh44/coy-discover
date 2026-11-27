"use client";

import { useEffect, useRef } from "react";
import { Icon } from "./Icon";
import type { Profile } from "@/lib/types";

type MatchDialogProps = {
  profile: Profile;
  onClose: () => void;
  onMatches: () => void;
  mode?: "match" | "profile";
};

export function MatchDialog({ profile, onClose, onMatches, mode = "match" }: MatchDialogProps) {
  const dialogRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const previousActiveElement = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialogRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
        return;
      }

      if (event.key === "Tab" && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
          ),
        );
        if (focusable.length === 0) {
          event.preventDefault();
          return;
        }

        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previousActiveElement?.focus();
    };
  }, [onClose]);

  return (
    <div
      className="match-overlay"
      onClick={onClose}
      role="presentation"
    >
      <section
        aria-labelledby="match-title"
        aria-modal="true"
        className="match-dialog"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        ref={dialogRef}
        tabIndex={-1}
      >
        <button
          aria-label={mode === "match" ? "Close match" : "Close demo profile"}
          className="match-dialog__close"
          onClick={onClose}
        >
          <Icon name="close" />
        </button>
        {mode === "match" ? (
          <>
            <span className="match-dialog__sparkle match-dialog__sparkle--one">✦</span>
            <span className="match-dialog__sparkle match-dialog__sparkle--two">✧</span>
          </>
        ) : null}
        <div className="match-dialog__avatars">
          <div
            aria-label="Your profile"
            className="match-avatar match-avatar--you"
            role="img"
          >
            N
          </div>
          <span
            aria-hidden={mode === "profile"}
            className={`match-dialog__heart${mode === "profile" ? " match-dialog__heart--hidden" : ""}`}
          >
            <Icon name="heart" />
          </span>
          <div className="match-avatar match-avatar--fallback">
            <span aria-hidden="true">{profile.name.charAt(0)}</span>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              alt={`${profile.name}'s profile`}
              decoding="async"
              height="164"
              onError={(event) => {
                event.currentTarget.style.display = "none";
              }}
              src={profile.photo}
              width="164"
            />
          </div>
        </div>
        {mode === "match" ? (
          <>
            <span className="eyebrow eyebrow--center">THE FEELING IS MUTUAL</span>
            <h2 id="match-title">It&apos;s a match!</h2>
            <p>
              You and {profile.name} liked each other. That&apos;s a pretty lovely place to start.
            </p>
          </>
        ) : (
          <>
            <span className="eyebrow eyebrow--center">DEMO PROFILE</span>
            <h2 id="match-title">{profile.name}, {profile.age}</h2>
            <p className="match-dialog__location">{profile.location} · Sample profile</p>
            <p>{profile.bio}</p>
            <div className="match-dialog__interests" aria-label="Interests">
              {profile.interests.map((interest) => (
                <span key={interest}>{interest}</span>
              ))}
            </div>
          </>
        )}
        <button className="button button--primary match-dialog__cta" onClick={onMatches}>
          {mode === "match" ? "See your match" : "Back to matches"}
          <Icon name="arrow" />
        </button>
        <button className="match-dialog__later" onClick={onClose}>
          {mode === "match" ? "Keep discovering" : "Back to matches"}
        </button>
      </section>
    </div>
  );
}
