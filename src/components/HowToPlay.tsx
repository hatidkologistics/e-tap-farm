import React, { useState } from "react";

const steps = [
  "Choose a crop or livestock start from the Farm tab, then plant or raise it in an open slot.",
  "Check growth and care timers. Water crops or feed livestock when the care interval is ready.",
  "Harvest when a slot is ready. Each slot follows a seven-day cycle and needs a new start to renew.",
  "Use the City to process harvested goods; recipe inputs, outputs, and building durability matter.",
  "Buy starts with soft points or sell goods on the Market board. Soft points are in-game and cannot be withdrawn.",
  "Review missions for optional soft points, character XP, and energy. Wallet requests are separate and require verification and eligibility.",
];

export const HowToPlay: React.FC = () => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="font-semibold text-amber-300">
        How to Play
      </button>
      {open && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/85 p-4" role="dialog" aria-modal="true" aria-labelledby="how-to-play-title">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-4">
            <h2 id="how-to-play-title" className="text-lg font-bold text-amber-300">How to Play · 6 steps</h2>
            <ol className="mt-3 space-y-3">
              {steps.map((step, index) => (
                <li key={step} className="flex gap-3 text-xs leading-relaxed text-slate-300">
                  <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-amber-500/15 font-bold text-amber-300">{index + 1}</span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
            <p className="mt-4 rounded-xl border border-sky-500/20 bg-sky-500/5 p-3 text-[11px] leading-relaxed text-sky-200">
              E-TAP FARM is a non-investment game simulation. Activity, purchases, and progression have no guaranteed return on investment or guaranteed payout.
            </p>
            <button type="button" onClick={() => setOpen(false)} className="mt-3 w-full rounded-xl bg-slate-700 py-2 text-xs font-bold">Close guide</button>
          </div>
        </div>
      )}
    </>
  );
};
