import React from "react";

interface Props {
  versionCode: string;
  title: string;
  summary: string;
  isMandatory: boolean;
  onDismiss: () => void;
}

export const UpdateBanner: React.FC<Props> = ({ versionCode, title, summary, isMandatory, onDismiss }) => (
  <div className="bg-amber-500 text-slate-950 px-4 py-3 text-xs flex items-center justify-between gap-3">
    <div>
      <strong>Update {versionCode}: {title}</strong> — {summary}
    </div>
    {!isMandatory && (
      <button type="button" onClick={onDismiss} className="font-bold underline shrink-0">
        OK
      </button>
    )}
  </div>
);
