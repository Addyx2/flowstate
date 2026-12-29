"use client";

/** Previous / next buttons that scroll a horizontal slider by about one screenful. */
export function SliderArrows({ target }: { target: string }) {
  const move = (dir: 1 | -1) => {
    const el = document.getElementById(target);
    if (el)
      el.scrollBy({
        left: dir * Math.max(272, el.clientWidth * 0.8),
        behavior: "smooth",
      });
  };
  const btn =
    "tap flex size-8 items-center justify-center rounded-full border border-line bg-card text-muted transition hover:border-faint hover:text-ink";
  return (
    <span className="flex gap-2">
      <button
        type="button"
        aria-label="Previous notes"
        onClick={() => move(-1)}
        className={btn}
      >
        ‹
      </button>
      <button
        type="button"
        aria-label="Next notes"
        onClick={() => move(1)}
        className={btn}
      >
        ›
      </button>
    </span>
  );
}
