import React, { useState } from "react";
import { supabase } from "../lib/supabase";
import { PvpSprint } from "../components/PvpSprint";

export const EventsPage: React.FC<{ onWalletChange: () => Promise<void> }> = ({ onWalletChange }) => {
  const [campaignTitle, setCampaignTitle] = useState("");
  const [creativeUrl, setCreativeUrl] = useState("");
  const [submissionStatus, setSubmissionStatus] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submitCampaign = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    const { error } = await supabase.rpc("submit_ad_campaign", {
      p_title: campaignTitle.trim(),
      p_creative_url: creativeUrl.trim() || null,
    });
    setSubmissionStatus(error?.message ?? "Promotion submitted for Super Admin review.");
    if (!error) {
      setCampaignTitle("");
      setCreativeUrl("");
    }
    setSubmitting(false);
  };

  return (
    <div className="space-y-4">
      <section className="space-y-2 rounded-2xl border border-slate-800 bg-slate-900 p-4">
        <h2 className="font-bold text-amber-300">Weekly & Season Events</h2>
        <p className="text-xs text-slate-400">Sponsor pots split: 60% reward pool, 25% app revenue, 15% operating reserve & fee buffer.</p>
      </section>
      <PvpSprint onWalletChange={onWalletChange} />
      <form onSubmit={submitCampaign} className="space-y-2 rounded-2xl border border-slate-800 bg-slate-900 p-4">
        <h2 className="font-bold text-amber-300">Submit an Ad or Promotion</h2>
        <p className="text-[10px] text-slate-400">Submissions remain pending until reviewed. An optional creative must be an HTTPS or HTTP URL.</p>
        <input value={campaignTitle} onChange={(event) => setCampaignTitle(event.target.value)} required maxLength={120} placeholder="Campaign title" className="w-full rounded-xl bg-slate-800 p-2.5 text-xs" />
        <input type="url" value={creativeUrl} onChange={(event) => setCreativeUrl(event.target.value)} placeholder="Optional creative URL (https://…)" className="w-full rounded-xl bg-slate-800 p-2.5 text-xs" />
        <button type="submit" disabled={submitting || !campaignTitle.trim()} className="w-full rounded-xl bg-amber-500 py-2.5 text-xs font-bold text-slate-950 disabled:opacity-50">{submitting ? "Submitting…" : "Submit for Review"}</button>
        {submissionStatus && <p role="status" className="text-xs text-amber-300">{submissionStatus}</p>}
      </form>
    </div>
  );
};
