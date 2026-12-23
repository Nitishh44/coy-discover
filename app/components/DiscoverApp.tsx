"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Icon } from "./Icon";
import { MatchDialog } from "./MatchDialog";
import { ProfileCard } from "./ProfileCard";
import type { Profile, SwipeAction } from "@/lib/types";

type View = "home" | "discover" | "matches";
type SwipeResponse = {
  action: SwipeAction;
  matched: boolean;
  profile?: Profile;
};

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const result: unknown = await response.json();

  if (!response.ok) {
    const message =
      result && typeof result === "object" && "error" in result
        ? String(result.error)
        : "Something went wrong. Please try again.";
    throw new Error(message);
  }

  return result as T;
}

async function ensureDemoSession(): Promise<void> {
  const response = await fetch("/api/demo-session", { method: "POST" });
  if (response.ok) {
    return;
  }

  let message = "Unable to start your demo session. Please try again.";
  try {
    const result: unknown = await response.json();
    if (result && typeof result === "object" && "error" in result) {
      message = String(result.error);
    }
  } catch {
    // Keep the generic message when the endpoint does not return JSON.
  }

  throw new Error(message);
}

const navigation: { view: View; label: string; icon: "home" | "discover" | "heart" }[] = [
  { view: "home", label: "Home", icon: "home" },
  { view: "discover", label: "Discover", icon: "discover" },
  { view: "matches", label: "Matches", icon: "heart" },
];

export function DiscoverApp() {
  const [view, setView] = useState<View>("discover");
  const [feed, setFeed] = useState<Profile[]>([]);
  const [matches, setMatches] = useState<Profile[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSwiping, setIsSwiping] = useState(false);
  const [swipeAnimation, setSwipeAnimation] = useState<SwipeAction | null>(null);
  const [matchToCelebrate, setMatchToCelebrate] = useState<Profile | null>(null);
  const [profileToView, setProfileToView] = useState<Profile | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [swipeFeedback, setSwipeFeedback] = useState("");
  const currentProfile = feed[0];

  useEffect(() => {
    let active = true;

    async function loadInitialData() {
      try {
        await ensureDemoSession();
        const [profiles, currentMatches] = await Promise.all([
          fetchJson<Profile[]>("/api/feed"),
          fetchJson<Profile[]>("/api/matches"),
        ]);
        if (active) {
          setFeed(profiles);
          setMatches(currentMatches);
        }
      } catch (error) {
        if (active) {
          setErrorMessage(
            error instanceof Error ? error.message : "We couldn’t load your discovery feed.",
          );
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    void loadInitialData();
    return () => {
      active = false;
    };
  }, []);

  async function handleSwipe(action: SwipeAction) {
    if (!currentProfile || isSwiping) {
      return;
    }

    const swipedProfile = currentProfile;
    setIsSwiping(true);
    setErrorMessage(null);
    setSwipeAnimation(action);

    await new Promise((resolve) => window.setTimeout(resolve, 220));

    setFeed((profiles) => profiles.filter((profile) => profile.id !== swipedProfile.id));
    setSwipeFeedback(
      action === "pass"
        ? `${swipedProfile.name} was passed`
        : `${swipedProfile.name} was liked`,
    );
    setSwipeAnimation(null);
    setIsSwiping(false);

    try {
      const result = await fetchJson<SwipeResponse>("/api/swipe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileId: swipedProfile.id, action }),
      });

      const matchedProfile = result.profile;
      if (result.matched && matchedProfile) {
        setSwipeFeedback(`You matched with ${swipedProfile.name}`);
        setMatches((current) =>
          current.some((profile) => profile.id === matchedProfile.id)
            ? current
            : [matchedProfile, ...current],
        );
        setMatchToCelebrate(matchedProfile);
      }
    } catch (error) {
      setFeed((profiles) =>
        profiles.some((profile) => profile.id === swipedProfile.id)
          ? profiles
          : [swipedProfile, ...profiles],
      );
      setSwipeFeedback("");
      setErrorMessage(
        error instanceof Error ? error.message : "We couldn’t save that swipe. Try again.",
      );
    }
  }

  async function openMatches() {
    setView("matches");
    setErrorMessage(null);
    try {
      setMatches(await fetchJson<Profile[]>("/api/matches"));
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "We couldn’t load your matches.");
    }
  }

  async function reloadData() {
    setErrorMessage(null);
    setIsLoading(true);
    try {
      await ensureDemoSession();
      const [profiles, currentMatches] = await Promise.all([
        fetchJson<Profile[]>("/api/feed"),
        fetchJson<Profile[]>("/api/matches"),
      ]);
      setFeed(profiles);
      setMatches(currentMatches);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Please try again.");
    } finally {
      setIsLoading(false);
    }
  }

  function openView(nextView: View) {
    setErrorMessage(null);
    if (nextView === "matches") {
      void openMatches();
      return;
    }
    setView(nextView);
  }

  function closeMatchDialog() {
    setMatchToCelebrate(null);
  }

  function openMatchesView() {
    setMatchToCelebrate(null);
    setProfileToView(null);
    setView("matches");
  }

  return (
    <div className="app-shell">
      <p aria-live="polite" className="sr-only">
        {swipeFeedback}
      </p>
      <aside className="sidebar">
        <Link aria-label="Coy Discover home" className="brand" href="/">
          <span className="brand__mark">
            <Icon name="heart" />
          </span>
          <span className="brand__wordmark">
            coy<span>.</span>
            <small>DISCOVER</small>
          </span>
        </Link>

        <div className="sidebar__label">YOUR SPACE</div>
        <nav aria-label="Main navigation" className="sidebar__nav">
          {navigation.map((item) => (
            <button
              aria-current={view === item.view ? "page" : undefined}
              className={`nav-link${view === item.view ? " nav-link--active" : ""}`}
              key={item.view}
              onClick={() => openView(item.view)}
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
              {item.view === "matches" && matches.length > 0 ? (
                <span className="nav-link__count">{matches.length}</span>
              ) : null}
            </button>
          ))}
        </nav>

        <div className="sidebar__note">
          <div className="sidebar__note-icon">
            <Icon name="sparkles" />
          </div>
          <p>Good connections start with being yourself.</p>
          <span>Take your time. There&apos;s no rush.</span>
        </div>

        <div className="sidebar__profile">
          <div className="sidebar__profile-avatar">N</div>
          <div>
            <strong>Nia Carter</strong>
            <span>Demo profile</span>
          </div>
          <span className="sidebar__profile-status" aria-hidden="true" title="Demo profile" />
        </div>
      </aside>

      <main aria-busy={isLoading || isSwiping} className="main-panel">
        <header className="topbar">
          <Link aria-label="Coy Discover" className="brand brand--mobile" href="/">
            <span className="brand__mark">
              <Icon name="heart" />
            </span>
            <span className="brand__wordmark">
              coy<span>.</span>
            </span>
          </Link>
          <div className="topbar__greeting">
            <span>YOUR PEOPLE, YOUR PACE</span>
            <strong>A little more you, a little more connection.</strong>
          </div>
          <button
            aria-label={`${matches.length} matches`}
            className="topbar__matches"
            onClick={() => openView("matches")}
          >
            <Icon name="heart" />
            {matches.length > 0 ? <span>{matches.length}</span> : null}
          </button>
        </header>

        <div className="content-area">
          {view === "home" ? (
            <section aria-labelledby="home-title" className="home-placeholder">
              <span className="eyebrow">COMING SOON</span>
              <h1 id="home-title">Home</h1>
              <p>Your home feed is a work in progress.</p>
            </section>
          ) : view === "matches" ? (
            <section aria-labelledby="matches-title" className="matches-view">
              <div className="section-heading">
                <div>
                  <span className="eyebrow">THE FEELING IS MUTUAL</span>
                  <h1 id="matches-title">Your matches<span>.</span></h1>
                  <p>Mutual matches from this seeded demo. Good things start with a hello.</p>
                </div>
                <span className="matches-view__count">
                  {matches.length} {matches.length === 1 ? "connection" : "connections"}
                </span>
              </div>

              {errorMessage ? (
                <div className="error-banner" role="alert">
                  {errorMessage}
                  <button onClick={() => void openMatches()}>Try again</button>
                </div>
              ) : null}

              {isLoading ? (
                <div className="matches-grid" aria-label="Loading matches">
                  {[0, 1, 2].map((item) => (
                    <div className="match-skeleton" key={item} />
                  ))}
                </div>
              ) : matches.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-state__icon">
                    <Icon name="heart" />
                  </div>
                  <h2>Your story is just getting started.</h2>
                  <p>When you and someone else like each other, you&apos;ll find them here.</p>
                  <button className="button button--primary" onClick={() => setView("discover")}>
                    Meet someone new
                    <Icon name="arrow" />
                  </button>
                </div>
              ) : (
                <div className="matches-grid">
                  {matches.map((profile) => (
                    <article className="match-card" key={profile.id}>
                      <div className="match-card__photo match-card__photo--fallback">
                        <span aria-hidden="true">{profile.name.charAt(0)}</span>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          alt={`${profile.name}'s profile photo`}
                          decoding="async"
                          height="460"
                          loading="lazy"
                          onError={(event) => {
                            event.currentTarget.style.display = "none";
                          }}
                          src={profile.photo}
                          width="360"
                        />
                      </div>
                      <div className="match-card__body">
                        <div>
                          <h2>
                            {profile.name}, {profile.age}
                          </h2>
                          <p>
                            <Icon name="map" />
                            {profile.location} · Sample
                          </p>
                        </div>
                        <span className="match-card__mutual">
                          <Icon name="heart" />
                          It&apos;s mutual
                        </span>
                        <p className="match-card__prompt">Your next hello is yours to write.</p>
                        <button
                          className="match-card__action"
                          onClick={() => setProfileToView(profile)}
                          type="button"
                        >
                          View demo profile
                          <Icon name="arrow" />
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          ) : (
            <section aria-labelledby="discover-title" className="discover-view">
              <div className="section-heading discover-heading">
                <div>
                  <span className="eyebrow">MAKE A LITTLE ROOM FOR MAGIC</span>
                  <h1 id="discover-title">Discover<span>.</span></h1>
                  <p>Good people, good energy. See who you might click with.</p>
                </div>
                <div className="discover-heading__counter">
                  <span className="discover-heading__counter-icon">
                    <Icon name="sparkles" />
                  </span>
                  <span>
                    <strong>{isLoading ? "—" : feed.length}</strong>
                    <small>people to meet</small>
                  </span>
                </div>
              </div>

              <div className="discovery-layout">
                <div className="discovery-card-column">
                  <div className="discovery-context">
                    <span className="discovery-context__dot" />
                    <span>DEMO DISCOVERY AREA</span>
                    <span className="discovery-context__divider" />
                    <Icon name="map" />
                    <span>New York, NY (sample)</span>
                  </div>

                  {errorMessage ? (
                    <div className="error-banner" role="alert">
                      {errorMessage}
                      <button onClick={() => void reloadData()}>Try again</button>
                    </div>
                  ) : null}

                  {isLoading ? (
                    <div aria-label="Loading profiles" className="profile-skeleton">
                      <div className="profile-skeleton__shine" />
                    </div>
                  ) : currentProfile ? (
                    <>
                      <div className="profile-card-stage">
                        {feed.length > 1 ? <div aria-hidden="true" className="profile-card-peek" /> : null}
                        <ProfileCard
                          onSwipe={(action) => void handleSwipe(action)}
                          profile={currentProfile}
                          swipeAnimation={swipeAnimation}
                        />
                      </div>
                      <div className="swipe-controls">
                        <button
                          aria-label={`Pass on ${currentProfile.name}`}
                          className="swipe-button swipe-button--pass"
                          disabled={isSwiping}
                          onClick={() => void handleSwipe("pass")}
                        >
                          <Icon name="close" />
                        </button>
                        <span className="swipe-controls__hint">NOT YOUR TYPE? NO WORRIES.</span>
                        <button
                          aria-label={`Like ${currentProfile.name}`}
                          className="swipe-button swipe-button--like"
                          disabled={isSwiping}
                          onClick={() => void handleSwipe("like")}
                        >
                          <Icon name="heart" />
                        </button>
                      </div>
                      <p className="swipe-caption">
                        <span>PASS</span> or <span>LIKE</span> — you can&apos;t get this wrong.
                      </p>
                    </>
                  ) : (
                    <div className="empty-state empty-state--feed">
                      <div className="empty-state__icon">
                        <Icon name="check" />
                      </div>
                      <span className="eyebrow">YOU&apos;RE ALL CAUGHT UP</span>
                      <h2>That&apos;s everyone for now.</h2>
                      <p>You&apos;ve met all the people in your feed. Check back soon for someone new.</p>
                      <button
                        className="button button--secondary"
                        onClick={() => void openMatches()}
                      >
                        See your matches
                        <Icon name="arrow" />
                      </button>
                    </div>
                  )}
                </div>

                <aside className="discover-aside">
                  <div className="aside-note">
                    <div className="aside-note__icon">
                      <Icon name="sparkles" />
                    </div>
                    <span className="eyebrow">A LITTLE REMINDER</span>
                    <h2>Curiosity looks good on you.</h2>
                    <p>Take a moment with every profile. There&apos;s a person and a story behind each one.</p>
                  </div>
                  <div className="aside-tip">
                    <span className="aside-tip__number">01</span>
                    <div>
                      <strong>Keep it kind</strong>
                      <p>A little warmth goes a long way.</p>
                    </div>
                  </div>
                  <div className="aside-tip">
                    <span className="aside-tip__number">02</span>
                    <div>
                      <strong>Stay curious</strong>
                      <p>The best connections can surprise you.</p>
                    </div>
                  </div>
                </aside>
              </div>
            </section>
          )}
        </div>
      </main>

      <nav aria-label="Mobile navigation" className="mobile-nav">
        {navigation.map((item) => (
          <button
            aria-current={view === item.view ? "page" : undefined}
            className={`mobile-nav__item${view === item.view ? " mobile-nav__item--active" : ""}`}
            key={item.view}
            onClick={() => openView(item.view)}
          >
            <span className="mobile-nav__icon">
              <Icon name={item.icon} />
              {item.view === "matches" && matches.length > 0 ? (
                <span className="mobile-nav__badge">{matches.length}</span>
              ) : null}
            </span>
            <span>{item.label}</span>
          </button>
        ))}
      </nav>

      {matchToCelebrate ? (
        <MatchDialog
          onClose={closeMatchDialog}
          onMatches={openMatchesView}
          profile={matchToCelebrate}
        />
      ) : null}
      {profileToView ? (
        <MatchDialog
          mode="profile"
          onClose={() => setProfileToView(null)}
          onMatches={() => setProfileToView(null)}
          profile={profileToView}
        />
      ) : null}
    </div>
  );
}
