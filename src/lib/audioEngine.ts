import { supabase } from "./supabase";

export type MusicMode = "game_bgm" | "playlist" | "muted";

export interface AudioAsset {
  id: string;
  slot_key: string | null;
  title: string;
  category: "bgm" | "playlist" | "sfx" | "notification";
  file_url: string;
  sort_order: number;
  is_active: boolean;
}

class AudioEngine {
  private musicEl: HTMLAudioElement | null = null;
  private sfxEl: HTMLAudioElement | null = null;
  private mode: MusicMode = "game_bgm";
  private volume = 0.7;
  private globalMute = false;
  private playlist: AudioAsset[] = [];
  private trackIndex = 0;
  private slots: Record<string, AudioAsset> = {};
  private unlocked = false;

  unlock() {
    if (this.unlocked) return;
    this.unlocked = true;
    if (!this.musicEl) {
      this.musicEl = new Audio();
      this.musicEl.loop = false;
      this.musicEl.preload = "none";
      this.musicEl.addEventListener("ended", () => {
        if (this.mode === "playlist") this.nextTrack();
        else if (this.mode === "game_bgm" && this.musicEl) {
          this.musicEl.currentTime = 0;
          this.musicEl.play().catch(() => {});
        }
      });
      this.musicEl.addEventListener("error", () => {
        this.logError("warn", "Failed to load music MP3", { url: this.musicEl?.src });
        if (this.mode === "playlist") this.nextTrack();
      });
    }
    if (!this.sfxEl) {
      this.sfxEl = new Audio();
      this.sfxEl.preload = "none";
    }
  }

  async loadFromSupabase() {
    const [{ data: assets }, { data: settings }] = await Promise.all([
      supabase.from("audio_assets").select("*").eq("is_active", true).order("sort_order"),
      supabase.from("system_settings").select("key,value_json").eq("key", "audio_global").maybeSingle(),
    ]);

    if (settings?.value_json) {
      this.globalMute = Boolean(settings.value_json.global_mute);
      if (typeof settings.value_json.default_volume === "number") {
        this.volume = Math.max(0, Math.min(1, settings.value_json.default_volume));
      }
    }
    if (this.globalMute) this.musicEl?.pause();

    const list = (assets || []) as AudioAsset[];
    this.playlist = list.filter((a) => a.category === "playlist");
    this.slots = {};
    for (const item of list) {
      if (item.slot_key) this.slots[item.slot_key] = item;
    }
  }

  setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.musicEl) this.musicEl.volume = this.volume;
  }

  setMode(mode: MusicMode) {
    this.mode = mode;
    this.unlock();
    if (!this.musicEl) return;

    if (mode === "muted" || this.globalMute) {
      this.musicEl.pause();
      return;
    }

    if (mode === "game_bgm") {
      const bgm = this.slots["bgm_farm_day"];
      if (bgm?.file_url) {
        this.musicEl.src = bgm.file_url;
        this.musicEl.volume = this.volume;
        this.musicEl.play().catch(() => {});
      }
    } else if (mode === "playlist") {
      this.playCurrentTrack();
    }
  }

  playCurrentTrack() {
    if (!this.musicEl || this.globalMute || this.mode === "muted") return;
    const track = this.playlist[this.trackIndex];
    if (!track?.file_url) return;
    this.musicEl.src = track.file_url;
    this.musicEl.volume = this.volume;
    this.musicEl.play().catch(() => {});
  }

  nextTrack() {
    if (!this.playlist.length) return;
    this.trackIndex = (this.trackIndex + 1) % this.playlist.length;
    this.playCurrentTrack();
  }

  prevTrack() {
    if (!this.playlist.length) return;
    this.trackIndex = (this.trackIndex - 1 + this.playlist.length) % this.playlist.length;
    this.playCurrentTrack();
  }

  playSfx(slotKey: string) {
    if (this.globalMute || !this.sfxEl) return;
    const asset = this.slots[slotKey];
    if (!asset?.file_url) return;
    this.sfxEl.src = asset.file_url;
    this.sfxEl.volume = this.volume;
    this.sfxEl.play().catch(() => {});
  }

  getPlaylist() {
    return this.playlist;
  }

  getCurrentTrack() {
    return this.playlist[this.trackIndex] || null;
  }

  getVolume() {
    return this.volume;
  }

  private async logError(severity: "info" | "warn" | "critical", message: string, payload: Record<string, unknown>) {
    try {
      await supabase.from("system_errors").insert({
        severity,
        module: "audio",
        error_code: "AUDIO_PLAYBACK_ERR",
        message,
        payload,
      });
    } catch {
      // silent fallback
    }
  }
}

export const audioEngine = new AudioEngine();
