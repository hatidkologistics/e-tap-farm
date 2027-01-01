import React, { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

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

export const AdminDashboard: React.FC = () => {
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<"bgm" | "playlist" | "sfx" | "notification">("playlist");
  const [slotKey, setSlotKey] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [updVersion, setUpdVersion] = useState("v1.0.1");
  const [updTitle, setUpdTitle] = useState("");
  const [updSummary, setUpdSummary] = useState("");
  const [errors, setErrors] = useState<Array<{ id: string; severity: string; module: string; message: string; is_resolved: boolean }>>([]);
  const [status, setStatus] = useState<string | null>(null);
  const [isSettlementAdmin, setIsSettlementAdmin] = useState(false);
  const [cashInRequests, setCashInRequests] = useState<CashInRequest[]>([]);
  const [cashOutRequests, setCashOutRequests] = useState<CashOutRequest[]>([]);
  const [cashOutNotes, setCashOutNotes] = useState<Record<number, string>>({});
  const [queueError, setQueueError] = useState<string | null>(null);
  const [settlementBusy, setSettlementBusy] = useState<string | null>(null);

  const loadErrors = async () => {
    const { data } = await supabase
      .from("system_errors")
      .select("id,severity,module,message,is_resolved")
      .order("created_at", { ascending: false })
      .limit(20);
    setErrors((data || []) as any);
  };

  const loadSettlementQueue = async () => {
    const [cashIns, cashOuts] = await Promise.all([
      supabase
        .from("cash_in_requests")
        .select("id,amount,payment_rail,reference_number,created_at")
        .eq("status", "pending")
        .order("created_at", { ascending: true }),
      supabase
        .from("cash_out_requests")
        .select("id,amount_php,payment_rail,payout_destination,fee_php,net_php,created_at")
        .eq("status", "pending")
        .order("created_at", { ascending: true }),
    ]);

    if (cashIns.error || cashOuts.error) {
      setQueueError(cashIns.error?.message ?? cashOuts.error?.message ?? "Could not load settlement requests.");
      return;
    }

    setCashInRequests((cashIns.data ?? []) as CashInRequest[]);
    setCashOutRequests((cashOuts.data ?? []) as CashOutRequest[]);
    setQueueError(null);
  };

  useEffect(() => {
    loadErrors();
  }, []);

  useEffect(() => {
    const checkSettlementAdmin = async () => {
      const { data, error } = await supabase.auth.getUser();
      if (error) {
        setQueueError(error.message);
        return;
      }

      const authorized = data.user?.email?.toLowerCase() === "hatidkologistics@gmail.com";
      setIsSettlementAdmin(authorized);
      if (authorized) await loadSettlementQueue();
    };

    void checkSettlementAdmin();
  }, []);

  const approveCashIn = async (requestId: number) => {
    setSettlementBusy(`cash-in:${requestId}`);
    try {
      const { error } = await supabase.rpc("approve_cash_in", { request_id: requestId });
      if (error) {
        setStatus(error.message);
      } else {
        setStatus("Cash-in request approved.");
        await loadSettlementQueue();
      }
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not approve cash-in request.");
    } finally {
      setSettlementBusy(null);
    }
  };

  const resolveCashOut = async (requestId: number, decision: "paid" | "rejected") => {
    setSettlementBusy(`cash-out:${requestId}`);
    try {
      const { error } = await supabase.rpc("resolve_cash_out", {
        request_id: requestId,
        decision,
        note: cashOutNotes[requestId]?.trim() || null,
      });
      if (error) {
        setStatus(error.message);
      } else {
        setStatus(decision === "paid" ? "Cash-out marked paid." : "Cash-out request rejected.");
        await loadSettlementQueue();
      }
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not resolve cash-out request.");
    } finally {
      setSettlementBusy(null);
    }
  };

  const uploadMp3 = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    const path = `${category}/${Date.now()}_${file.name.replace(/\s+/g, "_")}`;
    const up = await supabase.storage.from("audio-assets").upload(path, file, { contentType: "audio/mpeg" });
    if (up.error) {
      setStatus(up.error.message);
      return;
    }
    const { data: pub } = supabase.storage.from("audio-assets").getPublicUrl(path);
    const { data: auth } = await supabase.auth.getUser();
    const ins = await supabase.from("audio_assets").insert({
      slot_key: slotKey.trim() || null,
      title: title.trim(),
      category,
      file_url: pub.publicUrl,
      uploaded_by: auth.user?.id,
    });
    setStatus(ins.error ? ins.error.message : "Na-upload na ang MP3 at naka-sync sa app.");
    setTitle("");
    setSlotKey("");
    setFile(null);
  };

  const publishUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    const ins = await supabase.from("app_updates").upsert({
      version_code: updVersion.trim(),
      title: updTitle.trim(),
      summary: updSummary.trim(),
      is_mandatory: false,
    });
    setStatus(ins.error ? ins.error.message : "Na-publish ang persistent system update notification.");
  };

  const resolveError = async (id: string) => {
    await supabase.from("system_errors").update({ is_resolved: true }).eq("id", id);
    await loadErrors();
  };

  return (
    <div className="space-y-4 text-xs">
      <form onSubmit={uploadMp3} className="rounded-2xl bg-slate-900 border border-amber-500/30 p-4 space-y-2">
        <h2 className="font-bold text-amber-300">Audio & Playlist MP3 Upload</h2>
        <select value={category} onChange={(e) => setCategory(e.target.value as any)} className="w-full rounded-xl bg-slate-800 p-2.5">
          <option value="playlist">Admin Playlist Track</option>
          <option value="bgm">Game BGM</option>
          <option value="sfx">Game SFX</option>
          <option value="notification">Notification Sound</option>
        </select>
        <input value={title} onChange={(e) => setTitle(e.target.value)} required placeholder="Track / Sound Title" className="w-full rounded-xl bg-slate-800 p-2.5" />
        <input value={slotKey} onChange={(e) => setSlotKey(e.target.value)} placeholder="Optional slot_key (e.g. bgm_farm_day, sfx_plant_harvest)" className="w-full rounded-xl bg-slate-800 p-2.5" />
        <input type="file" accept="audio/mpeg,audio/mp3" onChange={(e) => setFile(e.target.files?.[0] || null)} className="w-full text-slate-300" />
        <button type="submit" className="w-full rounded-xl bg-amber-500 text-slate-950 font-bold py-2.5">Upload MP3</button>
      </form>

      <form onSubmit={publishUpdate} className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-2">
        <h2 className="font-bold text-amber-300">System Update Notification</h2>
        <input value={updVersion} onChange={(e) => setUpdVersion(e.target.value)} placeholder="Version (e.g. v1.0.2)" className="w-full rounded-xl bg-slate-800 p-2.5" />
        <input value={updTitle} onChange={(e) => setUpdTitle(e.target.value)} required placeholder="Update Title" className="w-full rounded-xl bg-slate-800 p-2.5" />
        <input value={updSummary} onChange={(e) => setUpdSummary(e.target.value)} required placeholder="Short announcement" className="w-full rounded-xl bg-slate-800 p-2.5" />
        <button type="submit" className="w-full rounded-xl bg-emerald-500 text-slate-950 font-bold py-2.5">Broadcast Update</button>
      </form>

      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-2">
        <h2 className="font-bold text-amber-300">Error & Health Logs</h2>
        {errors.map((err) => (
          <div key={err.id} className="flex items-center justify-between gap-2 bg-slate-950/70 p-2.5 rounded-xl">
            <div>
              <span className="uppercase font-bold text-rose-400">[{err.severity}]</span> {err.module}: {err.message}
            </div>
            {!err.is_resolved && (
              <button type="button" onClick={() => resolveError(err.id)} className="px-2 py-1 rounded bg-slate-800 text-emerald-300">
                Resolve
              </button>
            )}
          </div>
        ))}
      </div>

      {isSettlementAdmin && (
        <section className="rounded-2xl bg-slate-900 border border-amber-500/30 p-4 space-y-3">
          <h2 className="font-bold text-amber-300">Settlement Queue</h2>
          {queueError && <p role="alert" className="text-rose-300">{queueError}</p>}

          <div className="space-y-2">
            <h3 className="font-semibold text-slate-200">Pending Cash-Ins</h3>
            {cashInRequests.length ? cashInRequests.map((request) => (
              <div key={request.id} className="rounded-xl bg-slate-950/70 p-3 space-y-2">
                <p>₱{Number(request.amount).toFixed(2)} via {request.payment_rail}</p>
                <p className="text-slate-400">Reference: {request.reference_number || "—"}</p>
                <button
                  type="button"
                  disabled={settlementBusy !== null}
                  onClick={() => void approveCashIn(request.id)}
                  className="rounded-lg bg-emerald-500 px-3 py-1.5 font-semibold text-slate-950 disabled:opacity-50"
                >
                  {settlementBusy === `cash-in:${request.id}` ? "Approving..." : "Approve"}
                </button>
              </div>
            )) : <p className="text-slate-400">No pending cash-ins.</p>}
          </div>

          <div className="space-y-2 border-t border-slate-800 pt-3">
            <h3 className="font-semibold text-slate-200">Pending Cash-Outs</h3>
            {cashOutRequests.length ? cashOutRequests.map((request) => (
              <div key={request.id} className="rounded-xl bg-slate-950/70 p-3 space-y-2">
                <p>₱{Number(request.amount_php).toFixed(2)} via {request.payment_rail}</p>
                <p className="text-slate-300">Payout destination: {request.payout_destination}</p>
                <p className="text-slate-400">Fee: ₱{Number(request.fee_php).toFixed(2)} · Net PHP: ₱{Number(request.net_php).toFixed(2)}</p>
                <input
                  value={cashOutNotes[request.id] ?? ""}
                  onChange={(event) => setCashOutNotes((notes) => ({ ...notes, [request.id]: event.target.value }))}
                  placeholder="Optional payout reference / note"
                  className="w-full rounded-xl bg-slate-800 p-2.5"
                  aria-label={`Optional note for cash-out ${request.id}`}
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={settlementBusy !== null}
                    onClick={() => void resolveCashOut(request.id, "paid")}
                    className="rounded-lg bg-emerald-500 px-3 py-1.5 font-semibold text-slate-950 disabled:opacity-50"
                  >
                    {settlementBusy === `cash-out:${request.id}` ? "Saving..." : "Mark Paid"}
                  </button>
                  <button
                    type="button"
                    disabled={settlementBusy !== null}
                    onClick={() => void resolveCashOut(request.id, "rejected")}
                    className="rounded-lg bg-rose-500 px-3 py-1.5 font-semibold text-slate-950 disabled:opacity-50"
                  >
                    Reject
                  </button>
                </div>
              </div>
            )) : <p className="text-slate-400">No pending cash-outs.</p>}
          </div>
        </section>
      )}

      {status && <p className="text-amber-300">{status}</p>}
    </div>
  );
};
