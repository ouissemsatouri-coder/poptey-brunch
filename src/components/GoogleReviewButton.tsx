"use client";

/**
 * Ouvre le lien officiel d'avis Google dans un nouvel onglet.
 * Le clic est compté de façon agrégée (compteur journalier), sans cookie ni lien avec le jeu.
 */
export function GoogleReviewButton({ url }: { url: string }) {
  if (!url) {
    return (
      <span className="btn btn-primary" aria-disabled="true">
        Donner mon avis sur Google
      </span>
    );
  }
  return (
    <a
      className="btn btn-primary"
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => {
        try {
          navigator.sendBeacon?.("/api/google-click");
        } catch {
          /* sans importance */
        }
      }}
    >
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
        <path fill="currentColor" d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7L12 17.3 5.8 21l1.6-7L2 9.2l7.1-.6z" />
      </svg>
      Donner mon avis sur Google
    </a>
  );
}
