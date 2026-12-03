export function Flash({ ok, err }: { ok?: string; err?: string }) {
  if (!ok && !err) return null;
  return (
    <p className={`flash ${err ? "flash-bad" : "flash-ok"}`} role={err ? "alert" : "status"} data-testid="flash">
      {err ?? ok}
    </p>
  );
}
