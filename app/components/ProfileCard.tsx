"use client";

import { useRef, useState } from "react";
import type { PointerEvent } from "react";
import { Icon } from "./Icon";
import type { Profile, SwipeAction } from "@/lib/types";

type ProfileCardProps = {
  profile: Profile;
  swipeAnimation: SwipeAction | null;
  onSwipe: (action: SwipeAction) => void;
};

const SWIPE_THRESHOLD = 92;

export function ProfileCard({ profile, swipeAnimation, onSwipe }: ProfileCardProps) {
  const [dragX, setDragX] = useState(0);
  const pointerStartX = useRef<number | null>(null);

  function handlePointerDown(event: PointerEvent<HTMLElement>) {
    if (swipeAnimation || !event.isPrimary) {
      return;
    }

    pointerStartX.current = event.clientX;
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event: PointerEvent<HTMLElement>) {
    if (pointerStartX.current === null) {
      return;
    }
    setDragX(event.clientX - pointerStartX.current);
  }

  function finishDrag(event: PointerEvent<HTMLElement>) {
    if (pointerStartX.current === null) {
      return;
    }

    const distance = event.clientX - pointerStartX.current;
    pointerStartX.current = null;
    setDragX(0);

    if (Math.abs(distance) >= SWIPE_THRESHOLD) {
      onSwipe(distance > 0 ? "like" : "pass");
    }
  }

  function cancelDrag() {
    pointerStartX.current = null;
    setDragX(0);
  }

  const dragStyle =
    dragX === 0
      ? undefined
      : { transform: `translateX(${dragX}px) rotate(${dragX / 18}deg)` };

  return (
    <article
      aria-label={`${profile.name}, ${profile.age}`}
      className={`profile-card${swipeAnimation ? ` profile-card--${swipeAnimation}` : ""}`}
      onPointerCancel={cancelDrag}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrag}
      style={dragStyle}
    >
      <div className="profile-card__photo-fallback" aria-hidden="true">
        {profile.name.charAt(0)}
      </div>
      {/* Use a plain image so a failed external portrait can fall back to the profile initial. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        alt={`${profile.name}'s profile photo`}
        className="profile-card__photo"
        onError={(event) => {
          event.currentTarget.style.display = "none";
        }}
        src={profile.photo}
      />
      <div className="profile-card__shade" />

      <div className={`swipe-stamp swipe-stamp--like${dragX > 12 ? " is-visible" : ""}`}>
        <Icon name="heart" />
        LIKE
      </div>
      <div className={`swipe-stamp swipe-stamp--pass${dragX < -12 ? " is-visible" : ""}`}>
        <Icon name="close" />
        PASS
      </div>

      <div className="profile-card__topline">
        <span className="profile-card__online">
          <span className="online-dot" />
          Around today
        </span>
        <span className="profile-card__number">A GOOD FIRST IMPRESSION</span>
      </div>

      <div className="profile-card__details">
        <div className="profile-card__location">
          <Icon name="map" />
          {profile.location}
        </div>
        <h2>
          {profile.name}, <span>{profile.age}</span>
        </h2>
        <p className="profile-card__bio">{profile.bio}</p>
        <div className="interest-list" aria-label="Interests">
          {profile.interests.map((interest) => (
            <span className="interest-pill" key={interest}>
              {interest}
            </span>
          ))}
        </div>
      </div>
    </article>
  );
}
