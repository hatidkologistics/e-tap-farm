import React, { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { audioEngine } from "../lib/audioEngine";
import { SUPER_ADMIN_EMAIL } from "../lib/adminGuard";
import { CASH_OUT_FEE_PCT, DAILY_PAYOUT_CAP_PCT, MIN_CASH_OUT_PHP } from "../config/economy";

interface CashInRequest {
  id: number;
  amount: number;
  payment_rail: string;
  reference_number: string | null;
  created_at: string;
}

interface CashOutRequest {
  id: number;
  amount_php: number;
  payment_rail: string;
  payout_destination: string;
  fee_php: number;
  net_php: number;
  created_at: string;
}

interface DashboardSummary {
  total_users: number;
  active_users: number;
  offline_users: number;
  treasury_php: number;
  reserve_limit_php: number;
}

interface AudioAsset {
  id: string;
  slot_key: string | null;
  title: string;
  category: "bgm" | "playlist" | "sfx" | "notification";
  file_url: string;
  sort_order: number;
  is_active: boolean;
}

interface Campaign {
  id: string;
  title: string;
  creative_url: string | null;
  status: "pending" | "approved" | "rejected" | "paused";
  starts_at: string | null;
  ends_at: string | null;
  impression_cap: number | null;
  impressions: number;
  clicks: number;
  reports: number;
  created_at: string;
}

interface AuditEntry {
  id: number;
  actor_id: string | null;
  action: string;
  entity_table: string;
  entity_id: string | null;
  old_status: string | null;
  new_status: string | null;
  created_at: string;
}

interface SystemError {
  id: string;
  severity: string;
  module: string;
  message: string;
  is_resolved: boolean;
}

interface TreasuryHealth {
  color: "Green" | "Yellow" | "Red";
  float_php: number;
  daily_cap_php: number;
  pending_php: number;
  today_pending_php: number;
  pending_count: number;
  utc_day: string;
}

const decorationOptions = [
  { id: "flower_bed", label: "Flower bed" },
  { id: "lamp", label: "Lamp" },
  { id: "fountain", label: "Fountain" },
  { id: "tree", label: "Tree" },
  { id: "statue", label: "Statue" },
];

const emptySummary: DashboardSummary = {
  total_users: 0,
  active_users: 0,
  offline_users: 0,
  treasury_php: 0,
  reserve_limit_php: 0,
};

const inputClass = "w-full rounded-xl bg-slate-800 p-2.5 text-xs";
const cardClass = "space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-4";

const localDateTime = (value: string | null) => {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

export const AdminDashboard: React.FC = () => {
  const [authorized, setAuthorized] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [summary, setSummary] = useState<DashboardSummary>(emptySummary);
  const [reserveLimit, setReserveLimit] = useState("0");
  const [cashInRequests, setCashInRequests] = useState<CashInRequest[]>([]);
  const [cashOutRequests, setCashOutRequests] = useState<CashOutRequest[]>([]);
  const [cashOutNotes, setCashOutNotes] = useState<Record<number, string>>({});
  const [assets, setAssets] = useState<AudioAsset[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [errors, setErrors] = useState<SystemError[]>([]);
  const [defaultVolume, setDefaultVolume] = useState(0.7);
  const [globalMute, setGlobalMute] = useState(false);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<AudioAsset["category"]>("playlist");
  const [slotKey, setSlotKey] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [updateVersion, setUpdateVersion] = useState("v1.0.1");
  const [updateTitle, setUpdateTitle] = useState("");
  const [updateSummary, setUpdateSummary] = useState("");
  const [scheduleDrafts, setScheduleDrafts] = useState<Record<string, { starts: string; ends: string; cap: string }>>({});
  const [cashOutNotesBusy, setCashOutNotesBusy] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [treasuryHealth, setTreasuryHealth] = useState<TreasuryHealth | null>(null);
  const [voucherItems, setVoucherItems] = useState<string[]>([]);
  const [voucherDiscount, setVoucherDiscount] = useState(25);
  const [voucherExpiry, setVoucherExpiry] = useState(() => localDateTime(new Date(Date.now() + 24 * 60 * 60_000).toISOString()));
  const [voucherIdempotencyKey, setVoucherIdempotencyKey] = useState(() => crypto.randomUUID());

  const loadDashboard = async () => {
    const [
      overview,
      cashIns,
      cashOuts,
      audio,
      audioSettings,
      campaignsResult,
      audit,
      systemErrors,
      treasury,
    ] = await Promise.all([
      supabase.rpc("admin_get_dashboard"),
      supabase.from("cash_in_requests").select("id,amount,payment_rail,reference_number,created_at").eq("status", "pending").order("created_at"),
      supabase.from("cash_out_requests").select("id,amount_php,payment_rail,payout_destination,fee_php,net_php,created_at").eq("status", "pending").order("created_at"),
      supabase.from("audio_assets").select("id,slot_key,title,category,file_url,sort_order,is_active").order("sort_order"),
      supabase.from("system_settings").select("value_json").eq("key", "audio_global").maybeSingle(),
      supabase.from("etap_ad_campaigns").select("id,title,creative_url,status,starts_at,ends_at,impression_cap,impressions,clicks,reports,created_at").order("created_at", { ascending: false }),
      supabase.from("admin_audit_logs").select("id,actor_id,action,entity_table,entity_id,old_status,new_status,created_at").order("created_at", { ascending: false }).limit(25),
      supabase.from("system_errors").select("id,severity,module,message,is_resolved").order("created_at", { ascending: false }).limit(20),
      supabase.rpc("admin_get_treasury_health"),
    ]);

    const loadErrors = [
      overview.error && `Dashboard summary: ${overview.error.message}`,
      cashIns.error && `Cash-in queue: ${cashIns.error.message}`,
      cashOuts.error && `Cash-out queue: ${cashOuts.error.message}`,
      audio.error && `Audio manager: ${audio.error.message}`,
      audioSettings.error && `Audio settings: ${audioSettings.error.message}`,
      campaignsResult.error && `Ad submissions: ${campaignsResult.error.message}`,
      audit.error && `Audit log: ${audit.error.message}`,
      systemErrors.error && `Health logs: ${systemErrors.error.message}`,
      treasury.error && `Treasury status: ${treasury.error.message}`,
    ].filter(Boolean);
    setLoadError(loadErrors.length ? loadErrors.join(" · ") : null);
    if (overview.data) {
      const current = overview.data as DashboardSummary;
      setSummary(current);
      setReserveLimit(String(current.reserve_limit_php));
    }
    if (cashIns.data) setCashInRequests(cashIns.data as CashInRequest[]);
    if (cashOuts.data) setCashOutRequests(cashOuts.data as CashOutRequest[]);
    if (audio.data) setAssets(audio.data as AudioAsset[]);
    if (campaignsResult.data) setCampaigns(campaignsResult.data as Campaign[]);
    if (audit.data) setAuditEntries(audit.data as AuditEntry[]);
    if (systemErrors.data) setErrors(systemErrors.data as SystemError[]);
    if (treasury.data) setTreasuryHealth(treasury.data as TreasuryHealth);
    const settings = audioSettings.data?.value_json as { default_volume?: number; global_mute?: boolean } | null;
    if (settings) {
      if (typeof settings.default_volume === "number") setDefaultVolume(settings.default_volume);
      setGlobalMute(Boolean(settings.global_mute));
    }
  };

  useEffect(() => {
    let active = true;
    const authorize = async () => {
      const { data, error } = await supabase.auth.getUser();
      if (!active) return;
      const allowed = !error && data.user?.email?.toLowerCase() === SUPER_ADMIN_EMAIL;
      setAuthorized(allowed);
      setAuthChecked(true);
      if (allowed) await loadDashboard();
    };
    void authorize();
    return () => { active = false; };
  }, []);

  const approveCashIn = async (requestId: number) => {
    setBusy(true);
    try {
      const { error } = await supabase.rpc("approve_cash_in", { request_id: requestId });
      if (error) setStatus(error.message);
      else {
        setStatus("Cash-in request approved.");
        await loadDashboard();
      }
    } finally {
      setBusy(false);
    }
  };

  const resolveCashOut = async (requestId: number, decision: "paid" | "rejected") => {
    setCashOutNotesBusy(`${decision}:${requestId}`);
    try {
      const { error } = await supabase.rpc("resolve_cash_out", {
        request_id: requestId,
        decision,
        note: cashOutNotes[requestId]?.trim() || null,
      });
      if (error) setStatus(error.message);
      else {
        setStatus(decision === "paid" ? "Cash-out marked paid." : "Cash-out request rejected.");
        await loadDashboard();
      }
    } finally {
      setCashOutNotesBusy(null);
    }
  };

  const saveReserveLimit = async (event: React.FormEvent) => {
    event.preventDefault();
    const limit = Number(reserveLimit);
    if (!Number.isFinite(limit) || limit < 0) {
      setStatus("Reserve limit must be a non-negative amount.");
      return;
    }
    const { error } = await supabase.rpc("admin_set_reserve_limit", { p_limit: limit });
    setStatus(error?.message ?? "Treasury reserve limit updated.");
    if (!error) await loadDashboard();
  };

  const createVoucher = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!voucherItems.length) {
      setStatus("Select at least one decoration for the voucher.");
      return;
    }
    if (!voucherExpiry || new Date(voucherExpiry).getTime() <= Date.now()) {
      setStatus("Voucher expiry must be in the future.");
      return;
    }
    const { error } = await supabase.rpc("admin_create_economy_voucher", {
      p_item_ids: voucherItems,
      p_discount_pct: voucherDiscount,
      p_expires_at: new Date(voucherExpiry).toISOString(),
      p_idempotency_key: voucherIdempotencyKey,
    });
    setStatus(error?.message ?? "Discount voucher created and audit-logged.");
    if (!error) {
      setVoucherItems([]);
      setVoucherIdempotencyKey(crypto.randomUUID());
      await loadDashboard();
    }
  };

  const uploadAudio = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!file) {
      setStatus("Choose an MP3 file to upload.");
      return;
    }
    if (file.size > 25 * 1024 * 1024 || (!file.name.toLowerCase().endsWith(".mp3") && file.type !== "audio/mpeg")) {
      setStatus("Upload an MP3 audio file no larger than 25 MB.");
      return;
    }
    setBusy(true);
    const path = `${category}/${crypto.randomUUID()}_${file.name.replace(/[^A-Za-z0-9._-]/g, "_")}`;
    try {
      const upload = await supabase.storage.from("audio-assets").upload(path, file, { contentType: "audio/mpeg" });
      if (upload.error) {
        setStatus(upload.error.message);
        return;
      }
      const { data: publicUrl } = supabase.storage.from("audio-assets").getPublicUrl(path);
      const insert = await supabase.rpc("admin_register_audio_asset", {
        p_slot_key: slotKey.trim() || null,
        p_title: title.trim(),
        p_category: category,
        p_file_url: publicUrl.publicUrl,
      });
      if (insert.error) {
        setStatus(`Audio file uploaded, but track registration failed: ${insert.error.message}`);
        return;
      }
      setStatus("Audio track uploaded and added to the active playlist.");
      setTitle("");
      setSlotKey("");
      setFile(null);
      await loadDashboard();
    } finally {
      setBusy(false);
    }
  };

  const publishUpdate = async (event: React.FormEvent) => {
    event.preventDefault();
    const { error } = await supabase.from("app_updates").upsert({
      version_code: updateVersion.trim(),
      title: updateTitle.trim(),
      summary: updateSummary.trim(),
      is_mandatory: false,
    });
    setStatus(error?.message ?? "System update notification published.");
    if (!error) {
      setUpdateTitle("");
      setUpdateSummary("");
    }
  };

  const saveAudioSettings = async (event: React.FormEvent) => {
    event.preventDefault();
    const { error } = await supabase.rpc("admin_set_audio_settings", {
      p_default_volume: defaultVolume,
      p_global_mute: globalMute,
    });
    setStatus(error?.message ?? "Default audio volume and availability saved.");
    if (!error) {
      await audioEngine.loadFromSupabase();
      audioEngine.setVolume(defaultVolume);
    }
  };

  const updateTrack = async (asset: AudioAsset, changes: Partial<Pick<AudioAsset, "is_active" | "sort_order">>) => {
    const updated = { ...asset, ...changes };
    const { error } = await supabase.rpc("admin_update_audio_asset", {
      p_asset_id: String(updated.id),
      p_is_active: updated.is_active,
      p_sort_order: updated.sort_order,
    });
    if (error) setStatus(error.message);
    else {
      setStatus(`Updated audio track: ${updated.title}.`);
      await loadDashboard();
      await audioEngine.loadFromSupabase();
    }
  };

  const moveTrack = async (asset: AudioAsset, direction: -1 | 1) => {
    const playlist = assets.filter((track) => track.category === "playlist").sort((left, right) => left.sort_order - right.sort_order);
    const index = playlist.findIndex((track) => track.id === asset.id);
    const neighbor = playlist[index + direction];
    if (!neighbor) return;
    const [first, second] = await Promise.all([
      supabase.rpc("admin_update_audio_asset", {
        p_asset_id: String(asset.id),
        p_is_active: asset.is_active,
        p_sort_order: neighbor.sort_order,
      }),
      supabase.rpc("admin_update_audio_asset", {
        p_asset_id: String(neighbor.id),
        p_is_active: neighbor.is_active,
        p_sort_order: asset.sort_order,
      }),
    ]);
    const error = first.error ?? second.error;
    if (error) setStatus(error.message);
    else {
      setStatus("Playlist order updated.");
      await loadDashboard();
      await audioEngine.loadFromSupabase();
    }
  };

  const reviewCampaign = async (campaign: Campaign, decision: Campaign["status"]) => {
    const { error } = await supabase.rpc("admin_review_ad_campaign", {
      p_campaign_id: campaign.id,
      p_decision: decision,
    });
    setStatus(error?.message ?? `Campaign ${decision}.`);
    if (!error) await loadDashboard();
  };

  const saveCampaignSchedule = async (campaign: Campaign) => {
    const draft = scheduleDrafts[campaign.id] ?? {
      starts: localDateTime(campaign.starts_at),
      ends: localDateTime(campaign.ends_at),
      cap: String(campaign.impression_cap ?? 0),
    };
    if (!draft.starts || !draft.ends || Number(draft.cap) < 0) {
      setStatus("Set a valid campaign start, end, and non-negative impression cap.");
      return;
    }
    const { error } = await supabase.rpc("admin_schedule_ad_campaign", {
      p_campaign_id: campaign.id,
      p_starts_at: new Date(draft.starts).toISOString(),
      p_ends_at: new Date(draft.ends).toISOString(),
      p_impression_cap: Number(draft.cap),
    });
    setStatus(error?.message ?? "Campaign schedule and cap saved.");
    if (!error) await loadDashboard();
  };

  const resolveError = async (id: string) => {
    const { error } = await supabase.from("system_errors").update({ is_resolved: true }).eq("id", id);
    if (error) setStatus(error.message);
    else await loadDashboard();
  };

  const playlistAssets = assets
    .filter((asset) => asset.category === "playlist")
    .sort((left, right) => left.sort_order - right.sort_order);

  if (!authChecked) return <p className="text-sm text-slate-400">Verifying super admin access…</p>;
  if (!authorized) return <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-950/30 p-4 text-sm text-rose-200">Super Admin access required.</p>;

  return (
    <div className="space-y-4 text-xs">
      <section className="rounded-2xl border border-amber-500/30 bg-slate-900 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-bold text-amber-300">Super Admin Dashboard</p>
            <p className="mt-1 text-[10px] text-slate-400">👥 Live session counts · Active means signed in within the last 15 minutes</p>
          </div>
          <span className="rounded-full bg-amber-500/15 px-2.5 py-1 text-[10px] font-bold text-amber-200">🔒 {SUPER_ADMIN_EMAIL}</span>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {[
            ["Total Users", summary.total_users, "text-amber-300"],
            ["Active Users", summary.active_users, "text-emerald-300"],
            ["Offline Users", summary.offline_users, "text-slate-300"],
          ].map(([label, count, color]) => (
            <div key={String(label)} className="rounded-xl bg-slate-950/70 p-3">
              <p className="text-[10px] text-slate-400">{label}</p>
              <p className={`mt-1 text-xl font-extrabold ${color}`}>{Number(count).toLocaleString()}</p>
            </div>
          ))}
        </div>
      </section>

      <section className={cardClass}>
        <div>
          <h2 className="font-bold text-amber-300">Treasury & Settlement</h2>
          <p className="mt-1 text-[10px] text-slate-400">Float / reserve · UTC cap and queue health · Cash-In approval · Cash-Out verification</p>
        </div>
        <div className={`flex items-center justify-between rounded-xl border p-3 ${
          treasuryHealth?.color === "Red" ? "border-rose-400/40 bg-rose-500/10 text-rose-200"
            : treasuryHealth?.color === "Yellow" ? "border-amber-400/40 bg-amber-500/10 text-amber-200"
              : "border-emerald-400/40 bg-emerald-500/10 text-emerald-200"
        }`} role="status" aria-label="Treasury health">
          <span className="font-bold">{treasuryHealth?.color ?? "Loading"} Treasury Health</span>
          <span className="text-[10px]">UTC cap ₱{Number(treasuryHealth?.daily_cap_php ?? 0).toFixed(2)} · today ₱{Number(treasuryHealth?.today_pending_php ?? 0).toFixed(2)} · pending ₱{Number(treasuryHealth?.pending_php ?? 0).toFixed(2)} ({treasuryHealth?.pending_count ?? 0})</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-slate-950/70 p-3"><p className="text-slate-400">Treasury float</p><p className="mt-1 font-bold text-emerald-300">₱{Number(summary.treasury_php).toLocaleString("en-PH", { minimumFractionDigits: 2 })}</p></div>
          <div className="rounded-xl bg-slate-950/70 p-3"><p className="text-slate-400">Reserve limit</p><p className="mt-1 font-bold text-amber-200">₱{Number(summary.reserve_limit_php).toLocaleString("en-PH", { minimumFractionDigits: 2 })}</p></div>
        </div>
        <form onSubmit={saveReserveLimit} className="flex gap-2">
          <input type="number" min="0" step="0.01" value={reserveLimit} onChange={(event) => setReserveLimit(event.target.value)} aria-label="Treasury reserve limit in Philippine pesos" className={`${inputClass} min-w-0 flex-1`} />
          <button type="submit" className="rounded-xl bg-amber-500 px-3 font-bold text-slate-950">Set Reserve</button>
        </form>
        <div className="space-y-2 border-t border-slate-800 pt-3">
          <h3 className="font-semibold text-slate-200">Cash-In approval queue · {cashInRequests.length}</h3>
          {cashInRequests.length ? cashInRequests.map((request) => (
            <div key={request.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-950/70 p-3">
              <div><p>₱{Number(request.amount).toFixed(2)} via {request.payment_rail}</p><p className="text-slate-400">Ref: {request.reference_number || "—"}</p></div>
              <button type="button" disabled={busy} onClick={() => void approveCashIn(request.id)} className="rounded-lg bg-emerald-500 px-3 py-1.5 font-bold text-slate-950 disabled:opacity-50">Approve</button>
            </div>
          )) : <p className="text-slate-400">No pending cash-ins.</p>}
        </div>
        <div className="space-y-2 border-t border-slate-800 pt-3">
          <h3 className="font-semibold text-slate-200">Cash-Out queue · {cashOutRequests.length}</h3>
          <p className="text-[10px] text-slate-400">{CASH_OUT_FEE_PCT}% service fee · ₱{MIN_CASH_OUT_PHP} minimum · {DAILY_PAYOUT_CAP_PCT}% of eligible balance per UTC day. Limits remain enforced by the settlement RPC.</p>
          {cashOutRequests.length ? cashOutRequests.map((request) => (
            <div key={request.id} className="space-y-2 rounded-xl bg-slate-950/70 p-3">
              <p>₱{Number(request.amount_php).toFixed(2)} via {request.payment_rail} · Net ₱{Number(request.net_php).toFixed(2)} (fee ₱{Number(request.fee_php).toFixed(2)})</p>
              <p className="text-slate-400">Payout destination: {request.payout_destination}</p>
              <input value={cashOutNotes[request.id] ?? ""} onChange={(event) => setCashOutNotes((notes) => ({ ...notes, [request.id]: event.target.value }))} placeholder="Optional payout reference / note" className={inputClass} aria-label={`Optional note for cash-out ${request.id}`} />
              <div className="flex gap-2">
                <button type="button" disabled={cashOutNotesBusy !== null} onClick={() => void resolveCashOut(request.id, "paid")} className="rounded-lg bg-emerald-500 px-3 py-1.5 font-bold text-slate-950 disabled:opacity-50">{cashOutNotesBusy === `paid:${request.id}` ? "Saving…" : "Mark Paid"}</button>
                <button type="button" disabled={cashOutNotesBusy !== null} onClick={() => void resolveCashOut(request.id, "rejected")} className="rounded-lg bg-rose-500 px-3 py-1.5 font-bold text-white disabled:opacity-50">Reject</button>
              </div>
            </div>
          )) : <p className="text-slate-400">No pending cash-outs.</p>}
        </div>
      </section>

      <section className={cardClass}>
        <div>
          <h2 className="font-bold text-amber-300">Decoration Voucher Controls</h2>
          <p className="mt-1 text-[10px] text-slate-400">Button-based item selection. Server caps discounts at 25% and records voucher ID, items, discount, expiry, creator, and idempotency key in the audit log.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setVoucherItems(decorationOptions.map((item) => item.id))} className="rounded-lg bg-slate-700 px-3 py-2 font-semibold">Select All</button>
          <button type="button" onClick={() => setVoucherItems([])} className="rounded-lg bg-slate-700 px-3 py-2 font-semibold">Clear</button>
          {decorationOptions.map((item) => {
            const selected = voucherItems.includes(item.id);
            return <button key={item.id} type="button" aria-pressed={selected}
              onClick={() => setVoucherItems((current) => selected ? current.filter((value) => value !== item.id) : [...current, item.id])}
              className={`rounded-full border px-3 py-1.5 ${selected ? "border-amber-300 bg-amber-300/20 text-amber-100" : "border-slate-700 bg-slate-950 text-slate-300"}`}>
              {selected ? "✓ " : ""}{item.label}
            </button>;
          })}
        </div>
        <form onSubmit={createVoucher} className="grid gap-2 sm:grid-cols-2">
          <label className="text-[10px] text-slate-400">Discount · max 25%
            <input type="number" min="0.01" max="25" step="0.01" value={voucherDiscount} onChange={(event) => setVoucherDiscount(Number(event.target.value))} className={`${inputClass} mt-1`} />
          </label>
          <label className="text-[10px] text-slate-400">Expires (local time)
            <input type="datetime-local" value={voucherExpiry} onChange={(event) => setVoucherExpiry(event.target.value)} className={`${inputClass} mt-1`} />
          </label>
          <button type="submit" disabled={!voucherItems.length} className="rounded-xl bg-amber-500 py-2.5 font-bold text-slate-950 disabled:opacity-50 sm:col-span-2">Create Decoration Voucher</button>
        </form>
        <p className="break-all text-[9px] text-slate-500">Idempotency key: {voucherIdempotencyKey}</p>
      </section>

      <section className={cardClass}>
        <h2 className="font-bold text-amber-300">Sound Manager</h2>
        <form onSubmit={uploadAudio} className="space-y-2 rounded-xl bg-slate-950/70 p-3">
          <h3 className="font-semibold text-slate-200">Upload MP3 to Supabase Storage</h3>
          <select value={category} onChange={(event) => setCategory(event.target.value as AudioAsset["category"])} className={inputClass}>
            <option value="playlist">Playlist track</option><option value="bgm">Game BGM</option><option value="sfx">Game SFX</option><option value="notification">Notification</option>
          </select>
          <input value={title} onChange={(event) => setTitle(event.target.value)} required placeholder="Track title" className={inputClass} />
          <input value={slotKey} onChange={(event) => setSlotKey(event.target.value)} placeholder="Optional slot key, e.g. bgm_farm_day" className={inputClass} />
          <input type="file" accept=".mp3,audio/mpeg" onChange={(event) => setFile(event.target.files?.[0] ?? null)} className="w-full text-slate-300" />
          <button type="submit" disabled={busy || !file} className="w-full rounded-xl bg-amber-500 py-2.5 font-bold text-slate-950 disabled:opacity-50">Upload Track</button>
        </form>
        <form onSubmit={saveAudioSettings} className="space-y-2 rounded-xl bg-slate-950/70 p-3">
          <label className="block font-semibold text-slate-200">Default volume · {Math.round(defaultVolume * 100)}%
            <input type="range" min="0" max="1" step="0.05" value={defaultVolume} onChange={(event) => setDefaultVolume(Number(event.target.value))} className="mt-2 w-full accent-amber-400" />
          </label>
          <label className="flex items-center gap-2 text-slate-300"><input type="checkbox" checked={globalMute} onChange={(event) => setGlobalMute(event.target.checked)} /> Sound availability (global mute)</label>
          <button type="submit" className="w-full rounded-xl bg-slate-700 py-2 font-semibold">Save Sound Settings</button>
        </form>
        <div className="space-y-2">
          <h3 className="font-semibold text-slate-200">Playlist & tracks</h3>
          {assets.map((asset) => (
            <div key={asset.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-950/70 p-3">
              <div className="min-w-0"><p className="truncate font-semibold">{asset.title}</p><p className="text-[10px] text-slate-400">{asset.category} · order {asset.sort_order} · {asset.is_active ? "available" : "unavailable"}</p></div>
              <div className="flex gap-1">
                {asset.category === "playlist" && <>
                  <button type="button" disabled={playlistAssets[0]?.id === asset.id} onClick={() => void moveTrack(asset, -1)} className="rounded bg-slate-800 px-2 py-1 disabled:opacity-40" aria-label={`Move ${asset.title} earlier`}>↑</button>
                  <button type="button" disabled={playlistAssets[playlistAssets.length - 1]?.id === asset.id} onClick={() => void moveTrack(asset, 1)} className="rounded bg-slate-800 px-2 py-1 disabled:opacity-40" aria-label={`Move ${asset.title} later`}>↓</button>
                </>}
                <button type="button" onClick={() => void updateTrack(asset, { is_active: !asset.is_active })} className="rounded bg-slate-800 px-2 py-1 text-amber-200">{asset.is_active ? "Disable" : "Enable"}</button>
              </div>
            </div>
          ))}
          {!assets.length && <p className="text-slate-400">No uploaded audio tracks.</p>}
        </div>
      </section>

      <form onSubmit={publishUpdate} className={cardClass}>
        <h2 className="font-bold text-amber-300">System Update Notification</h2>
        <input value={updateVersion} onChange={(event) => setUpdateVersion(event.target.value)} required placeholder="Version, e.g. v1.0.2" className={inputClass} />
        <input value={updateTitle} onChange={(event) => setUpdateTitle(event.target.value)} required placeholder="Update title" className={inputClass} />
        <input value={updateSummary} onChange={(event) => setUpdateSummary(event.target.value)} required placeholder="Short announcement" className={inputClass} />
        <button type="submit" className="w-full rounded-xl bg-emerald-500 py-2.5 font-bold text-slate-950">Broadcast Update</button>
      </form>

      <section className={cardClass}>
        <h2 className="font-bold text-amber-300">Ads & Promotions Workflow</h2>
        <p className="text-[10px] text-slate-400">Review submissions, pause active campaigns, and set a schedule plus impression cap. Metrics update through the campaign event RPC.</p>
        {campaigns.map((campaign) => {
          const draft = scheduleDrafts[campaign.id] ?? {
            starts: localDateTime(campaign.starts_at),
            ends: localDateTime(campaign.ends_at),
            cap: String(campaign.impression_cap ?? 0),
          };
          return (
            <article key={campaign.id} className="space-y-2 rounded-xl bg-slate-950/70 p-3">
              <div className="flex items-start justify-between gap-2">
                <div><h3 className="font-semibold text-slate-100">{campaign.title}</h3><p className="text-[10px] uppercase text-amber-200">{campaign.status}</p></div>
                {campaign.creative_url && <a href={campaign.creative_url} target="_blank" rel="noreferrer" className="text-sky-300 underline">Creative</a>}
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <p className="rounded bg-slate-900 p-2"><strong className="block">{campaign.impressions}</strong><span className="text-[9px] text-slate-400">Impressions</span></p>
                <p className="rounded bg-slate-900 p-2"><strong className="block">{campaign.clicks}</strong><span className="text-[9px] text-slate-400">Clicks</span></p>
                <p className="rounded bg-slate-900 p-2"><strong className="block">{campaign.reports}</strong><span className="text-[9px] text-slate-400">Reports</span></p>
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
                <label className="text-[10px] text-slate-400">Starts<input type="datetime-local" value={draft.starts} onChange={(event) => setScheduleDrafts((value) => ({ ...value, [campaign.id]: { ...draft, starts: event.target.value } }))} className={`${inputClass} mt-1`} /></label>
                <label className="text-[10px] text-slate-400">Ends<input type="datetime-local" value={draft.ends} onChange={(event) => setScheduleDrafts((value) => ({ ...value, [campaign.id]: { ...draft, ends: event.target.value } }))} className={`${inputClass} mt-1`} /></label>
                <label className="text-[10px] text-slate-400">Impression cap<input type="number" min="0" value={draft.cap} onChange={(event) => setScheduleDrafts((value) => ({ ...value, [campaign.id]: { ...draft, cap: event.target.value } }))} className={`${inputClass} mt-1`} /></label>
              </div>
              <button type="button" onClick={() => void saveCampaignSchedule(campaign)} className="rounded-lg bg-slate-700 px-3 py-1.5 font-semibold">Save Schedule & Cap</button>
              <div className="flex flex-wrap gap-2 border-t border-slate-800 pt-2">
                {campaign.status === "pending" && <>
                  <button type="button" onClick={() => void reviewCampaign(campaign, "approved")} className="rounded-lg bg-emerald-500 px-3 py-1.5 font-bold text-slate-950">Approve</button>
                  <button type="button" onClick={() => void reviewCampaign(campaign, "rejected")} className="rounded-lg bg-rose-500 px-3 py-1.5 font-bold text-white">Reject</button>
                </>}
                {campaign.status === "approved" && <button type="button" onClick={() => void reviewCampaign(campaign, "paused")} className="rounded-lg bg-amber-500 px-3 py-1.5 font-bold text-slate-950">Pause</button>}
                {(campaign.status === "paused" || campaign.status === "rejected") && <button type="button" onClick={() => void reviewCampaign(campaign, "approved")} className="rounded-lg bg-emerald-500 px-3 py-1.5 font-bold text-slate-950">Approve / Resume</button>}
              </div>
            </article>
          );
        })}
        {!campaigns.length && <p className="text-slate-400">No campaign submissions yet.</p>}
      </section>

      <section className={cardClass}>
        <h2 className="font-bold text-amber-300">Audit Log</h2>
        {auditEntries.map((entry) => (
          <div key={entry.id} className="rounded-xl bg-slate-950/70 p-2.5">
            <p className="font-semibold text-slate-200">{entry.action} · {entry.entity_table}{entry.entity_id ? ` #${entry.entity_id}` : ""}</p>
            <p className="text-[10px] text-slate-400">{entry.old_status ?? "—"} → {entry.new_status ?? "—"} · {new Date(entry.created_at).toLocaleString()}</p>
          </div>
        ))}
        {!auditEntries.length && <p className="text-slate-400">No audit entries.</p>}
      </section>

      <section className={cardClass}>
        <h2 className="font-bold text-amber-300">Error & Health Logs</h2>
        {errors.map((error) => (
          <div key={error.id} className="flex items-center justify-between gap-2 rounded-xl bg-slate-950/70 p-2.5">
            <p><span className="font-bold uppercase text-rose-400">[{error.severity}]</span> {error.module}: {error.message}</p>
            {!error.is_resolved && <button type="button" onClick={() => void resolveError(error.id)} className="rounded bg-slate-800 px-2 py-1 text-emerald-300">Resolve</button>}
          </div>
        ))}
        {!errors.length && <p className="text-slate-400">No recent error logs.</p>}
      </section>
      {loadError && <p role="alert" className="rounded-xl bg-rose-950/40 p-3 text-rose-200">Some dashboard data could not be loaded: {loadError}</p>}
      {status && <p role="status" className="text-amber-300">{status}</p>}
    </div>
  );
};
