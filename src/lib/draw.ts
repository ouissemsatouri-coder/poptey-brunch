import { randomInt } from "node:crypto";

export type Outcome = {
  id: string;
  name: string;
  weight: number;
  isLosing: boolean;
  /** null = illimité (résultat perdant en mode « poids ») */
  stockRemaining: number | null;
  active: boolean;
};

/**
 * Deux modes de tirage :
 * - « weights » : poids configurés, lots épuisés exclus, résultat perdant illimité ;
 * - « pool » (réserve) : chaque résultat, perdant compris, a un nombre d'exemplaires ; le poids
 *   d'un résultat est son nombre d'exemplaires restants. C'est un tirage sans remise, équivalent
 *   à une liste de résultats mélangée à l'avance et distribuée dans l'ordre.
 */
export type DrawMode = "weights" | "pool";

export function drawWeight(o: Outcome, mode: DrawMode = "weights"): number {
  if (!o.active) return 0;
  if (mode === "pool") return Math.max(0, o.stockRemaining ?? 0);
  if (o.weight <= 0) return 0;
  return o.isLosing || (o.stockRemaining ?? 0) > 0 ? o.weight : 0;
}

export function isDrawable(o: Outcome, mode: DrawMode = "weights"): boolean {
  return drawWeight(o, mode) > 0;
}

/**
 * Probabilités effectives du prochain tirage. Les résultats épuisés ou inactifs sont exclus et les
 * probabilités sont recalculées. En mode « poids », s'il ne reste rien, le résultat perdant reçoit 100 %.
 * En mode « réserve », s'il ne reste rien, toutes les probabilités sont nulles (le jeu est terminé).
 */
export function effectiveProbabilities(outcomes: Outcome[], mode: DrawMode = "weights"): Map<string, number> {
  const total = outcomes.reduce((s, o) => s + drawWeight(o, mode), 0);
  const probs = new Map<string, number>();
  for (const o of outcomes) probs.set(o.id, total ? drawWeight(o, mode) / total : 0);
  if (total === 0 && mode === "weights") {
    const losing = outcomes.find((o) => o.isLosing);
    if (losing) probs.set(losing.id, 1);
  }
  return probs;
}

export function poolExhausted(outcomes: Outcome[]): boolean {
  return outcomes.reduce((s, o) => s + drawWeight(o, "pool"), 0) === 0;
}

/** Tirage pondéré avec le générateur aléatoire cryptographique de Node (crypto.randomInt). */
export function pickOutcome(
  outcomes: Outcome[],
  rand: (max: number) => number = (max) => randomInt(max),
  mode: DrawMode = "weights",
): Outcome {
  const drawable = outcomes.filter((o) => isDrawable(o, mode));
  const total = drawable.reduce((s, o) => s + drawWeight(o, mode), 0);
  if (total === 0) {
    const losing = outcomes.find((o) => o.isLosing);
    if (mode === "pool" || !losing) throw new Error("Aucun résultat disponible");
    return losing;
  }
  let r = rand(total);
  for (const o of drawable) {
    const w = drawWeight(o, mode);
    if (r < w) return o;
    r -= w;
  }
  return drawable[drawable.length - 1];
}
