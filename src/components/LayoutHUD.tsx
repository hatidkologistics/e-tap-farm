import React from "react";

interface Props {
  coins: number;
  rewardCredits: number;
  bvs: number;
  isSuperAdmin: boolean;
  activeTab: string;
  onSelectTab: (tab: string) => void;
}

export const LayoutHUD: React.FC<Props> = ({
  coins,
  rewardCredits,
  bvs,
  isSuperAdmin,
  activeTab,
  onSelectTab,
}) => {
  const tabs = [
    "farm",
    "city",
    "market",
    "events",
    "wallet",
    "friends",
    "settings",
    ...(isSuperAdmin ? ["admin"] : []),
  ];

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2 text-xs">
        <div className="rounded-xl bg-slate-900 border border-slate-800 p-2.5">
          <div className="text-slate-400">Coins</div>
          <div className="font-bold text-amber-400">{coins.toFixed(0)}</div>
        </div>
        <div className="rounded-xl bg-slate-900 border border-slate-800 p-2.5">
          <div className="text-slate-400">Reward Credits</div>
          <div className="font-bold text-emerald-400">{rewardCredits.toFixed(2)}</div>
        </div>
        <div className="rounded-xl bg-slate-900 border border-slate-800 p-2.5">
          <div className="text-slate-400">BVS</div>
          <div className="font-bold text-sky-400">{bvs.toFixed(0)}</div>
        </div>
      </div>

      <nav className="flex gap-1.5 overflow-x-auto pb-1 text-xs">
        {tabs.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => onSelectTab(t)}
            className={`px-3 py-1.5 rounded-xl capitalize font-semibold shrink-0 ${
              activeTab === t ? "bg-amber-500 text-slate-950" : "bg-slate-800 text-slate-300"
            }`}
          >
            {t}
          </button>
        ))}
      </nav>
    </div>
  );
};
