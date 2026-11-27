"use client";

import { Icon } from "./Icon";
import type { Profile } from "@/lib/types";

type MatchDialogProps = {
  profile: Profile;
  onClose: () => void;
  onMatches: () => void;
};

export function MatchDialog({ profile, onClose, onMatches }: MatchDialogProps) {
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
      >
        <button aria-label="Close match" className="match-dialog__close" onClick={onClose}>
          <Icon name="close" />
        </button>
        <span className="match-dialog__sparkle match-dialog__sparkle--one">✦</span>
        <span className="match-dialog__sparkle match-dialog__sparkle--two">✧</span>
        <div className="match-dialog__avatars">
          <div
            aria-label="Your profile"
            className="match-avatar match-avatar--you"
            role="img"
          >
            N
          </div>
          <span className="match-dialog__heart">
            <Icon name="heart" />
          </span>
          <div className="match-avatar match-avatar--fallback">
            <span aria-hidden="true">{profile.name.charAt(0)}</span>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              alt={`${profile.name}'s profile`}
              onError={(event) => {
                event.currentTarget.style.display = "none";
              }}
              src={profile.photo}
            />
          </div>
        </div>
        <span className="eyebrow eyebrow--center">THE FEELING IS MUTUAL</span>
        <h2 id="match-title">It&apos;s a match!</h2>
        <p>
          You and {profile.name} liked each other. That&apos;s a pretty lovely place to start.
        </p>
        <button className="button button--primary match-dialog__cta" onClick={onMatches}>
          See your match
          <Icon name="arrow" />
        </button>
        <button className="match-dialog__later" onClick={onClose}>
          Keep discovering
        </button>
      </section>
    </div>
  );
}
