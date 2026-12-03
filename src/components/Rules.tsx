import type { Campaign, Prize } from "@/lib/campaigns";
import { formatDateTime } from "@/lib/time";

/** Règlement du jeu, généré à partir des champs saisis par l'administrateur. */
export function Rules({ campaign: c, prizes, establishment }: { campaign: Campaign; prizes: Prize[]; establishment: string }) {
  const lots = prizes.filter((p) => !p.is_losing && p.active);
  return (
    <article>
      <h1>Règlement du jeu « {c.name} »</h1>
      <p>
        Jeu gratuit et sans obligation d’achat organisé par {establishment}. La participation au jeu est totalement indépendante
        du dépôt d’un avis en ligne, de son contenu ou de la note attribuée.
      </p>

      <h2>Article 1 – Organisateur</h2>
      <p>
        {c.organizer_name || "[Raison sociale à compléter]"}
        {"\n"}
        {c.organizer_address || "[Adresse à compléter]"}
        {"\n"}
        {c.organizer_registration || "[SIRET / RCS à compléter]"}
      </p>

      <h2>Article 2 – Durée</h2>
      <p>
        Le jeu se déroule du {formatDateTime(c.starts_at)} au {formatDateTime(c.ends_at)} (heure de Paris).
      </p>

      <h2>Article 3 – Conditions de participation</h2>
      <p>{c.participation_conditions || "[À compléter]"}</p>
      <p>
        {c.entry_mode === "direct"
          ? "La participation se fait directement depuis la page de la roue, sans achat, sans création de compte et sans communication d’adresse e-mail ni de numéro de téléphone. Une participation est autorisée par navigateur, grâce à un identifiant anonyme enregistré dans un cookie technique. Cette limite sert à éviter les doublons simples ; elle ne garantit pas une participation unique par personne."
          : "La participation nécessite un code de participation à usage unique, remis gratuitement et sans obligation d’achat au comptoir de l’établissement sur simple demande. Aucun compte, adresse e-mail ni numéro de téléphone n’est demandé. Chaque code ne peut être utilisé qu’une seule fois."}
      </p>

      <h2>Article 4 – Modalités de tirage</h2>
      <p>{c.draw_terms || "[À compléter]"}</p>
      <p>
        Le résultat est déterminé par le serveur au moyen d’un générateur aléatoire sécurisé, au moment où le participant lance la
        roue. Chaque résultat possède un poids de tirage ; les lots épuisés sont retirés du tirage et les chances sont recalculées
        à partir des poids restants. L’animation de la roue ne fait qu’afficher le résultat déjà fixé. La taille des cases de la
        roue ne représente pas les chances de gain.
      </p>

      <h2>Article 5 – Lots</h2>
      {lots.length ? (
        <ul>
          {lots.map((p) => (
            <li key={p.id}>
              {p.name}
              {p.description ? ` – ${p.description}` : ""} : {p.stock_initial ?? 0} exemplaire(s) mis en jeu
            </li>
          ))}
        </ul>
      ) : (
        <p>[Lots à compléter]</p>
      )}
      <p>Les lots ne peuvent être ni échangés, ni remboursés, ni convertis en espèces.</p>

      <h2>Article 6 – Retrait des lots</h2>
      <p>{c.redemption_terms || "[À compléter]"}</p>
      <p>
        Le gain doit être retiré dans un délai de {c.prize_validity_days} jour(s) à compter du tirage, sur présentation du code ou
        du QR code de retrait affiché à l’écran. Passé ce délai, le gain est perdu.
      </p>

      {c.rules_extra ? (
        <>
          <h2>Article 7 – Dispositions complémentaires</h2>
          <p>{c.rules_extra}</p>
        </>
      ) : null}

      <h2>Données personnelles</h2>
      <p>
        Le jeu ne collecte aucune donnée personnelle (ni nom, ni e-mail, ni téléphone). Seul un identifiant anonyme et aléatoire est
        conservé dans un cookie technique pour limiter les participations multiples depuis un même navigateur et permettre de
        réafficher un gain.
      </p>
    </article>
  );
}
