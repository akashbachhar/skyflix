/**
 * Plays an audio track that lives inside the video file. The server sends it
 * in 30-second pieces (/api/audio/...), and this feeds them into MediaSource
 * on an <audio> element, fetching ahead and after seeks.
 */
export class StreamedAudio {
  private ms = new MediaSource();
  private sb: SourceBuffer | null = null;
  private busy = false;
  private disposed = false;
  private ctrl: AbortController | null = null;
  private url: string;
  private hint = 0;
  private atEnd = false;
  /** the time range being fetched right now */
  private fetching: [number, number] | null = null;

  constructor(
    private el: HTMLAudioElement,
    src: string,
    private mime: string,
    startAt: number,
    private totalDuration: number,
  ) {
    this.url = src;
    this.hint = startAt;
    el.src = URL.createObjectURL(this.ms);
    this.ms.addEventListener(
      "sourceopen",
      () => {
        if (this.disposed) return;
        // the whole movie's length, so the audio can jump anywhere (otherwise it can't seek
        // past what has been downloaded so far)
        this.ms.duration = Number.isFinite(this.totalDuration) && this.totalDuration > 0 ? this.totalDuration : 6 * 3600;
        this.sb = this.ms.addSourceBuffer(mime);
        this.pump();
      },
      { once: true },
    );
    el.addEventListener("timeupdate", this.pump);
    el.addEventListener("seeking", this.onSeek);
  }

  static supported(mime: string) {
    return typeof MediaSource !== "undefined" && MediaSource.isTypeSupported(mime);
  }

  /** Tell it where the video is, before the audio element knows its own time. */
  seekHint(t: number) {
    this.hint = t;
    this.atEnd = false;
    this.pump();
  }

  private now() {
    return this.el.readyState > 0 ? this.el.currentTime : this.hint;
  }

  private bufferedEnd(t: number): number | null {
    const b = this.sb?.buffered;
    if (!b) return null;
    for (let i = 0; i < b.length; i++) if (b.start(i) <= t + 0.3 && b.end(i) > t) return b.end(i);
    return null;
  }

  private onSeek = () => {
    this.atEnd = false;
    const t = this.el.currentTime;
    // drop a fetch for the old position (but keep one that already covers the new one)
    const f = this.fetching;
    const covers = f && t >= f[0] - 0.5 && t < f[1];
    if (this.bufferedEnd(t) === null && this.busy && !covers) this.ctrl?.abort();
    this.pump();
  };

  /**
   * Adds a piece starting at `start` seconds. A converted piece begins with `priming`
   * seconds of encoder silence: it is placed that much earlier and the silence is cut
   * off, so pieces join without gaps.
   */
  private append(data: ArrayBuffer, start: number, priming: number) {
    return new Promise<void>((resolve, reject) => {
      const sb = this.sb!;
      sb.addEventListener("updateend", () => resolve(), { once: true });
      sb.addEventListener("error", () => reject(new Error("append failed")), { once: true });
      sb.appendWindowEnd = Infinity;
      sb.appendWindowStart = priming > 0 ? start : 0;
      sb.timestampOffset = start - priming;
      sb.appendBuffer(data);
    });
  }

  private trim(t: number) {
    const sb = this.sb;
    if (!sb || sb.updating || !sb.buffered.length) return;
    if (sb.buffered.start(0) < t - 120) sb.remove(0, t - 60); // keep memory small
  }

  pump = async () => {
    if (this.busy || this.disposed || !this.sb || this.sb.updating || this.atEnd) return;
    const t = this.now();
    const end = this.bufferedEnd(t);
    if (end !== null && end - t > 45) return;
    const from = end ?? t;

    this.busy = true;
    this.ctrl = new AbortController();
    try {
      // nothing playing yet: grab a short piece first so sound starts sooner
      // little buffered (just started or jumped): small pieces arrive fastest; then bigger ones
      const ahead = end === null ? 0 : end - t;
      const span = end === null ? 8 : ahead < 20 ? 15 : 30;
      this.fetching = [from, from + span];
      const res = await fetch(`${this.url}&t=${from.toFixed(3)}&d=${span}`, { signal: this.ctrl.signal });
      if (!res.ok) throw new Error(await res.text());
      const start = Number(res.headers.get("X-Start"));
      const priming = Number(res.headers.get("X-Priming")) || 0;
      const data = await res.arrayBuffer();
      if (this.disposed) return;
      if (!data.byteLength) {
        this.atEnd = true;
        if (this.ms.readyState === "open" && !this.sb.updating) this.ms.endOfStream();
        return;
      }
      await this.append(data, start, priming);
      this.trim(t);
    } catch (e) {
      // aborted by a seek: the seek fetches again. Anything else (a network blip, a slow
      // Drive): try again shortly, since a stuck audio element sends no timeupdate to retry on
      if ((e as Error)?.name !== "AbortError" && !this.disposed) {
        this.busy = false;
        this.fetching = null;
        setTimeout(this.pump, 2000);
        return;
      }
    } finally {
      this.busy = false;
      this.fetching = null;
    }
    if (!this.disposed) {
      const now = this.now();
      const ahead = this.bufferedEnd(now);
      if (ahead === null || ahead - now < 45) setTimeout(this.pump, 50);
    }
  };

  dispose() {
    this.disposed = true;
    this.ctrl?.abort();
    this.el.removeEventListener("timeupdate", this.pump);
    this.el.removeEventListener("seeking", this.onSeek);
    const src = this.el.src;
    this.el.pause();
    this.el.removeAttribute("src");
    this.el.load();
    if (src.startsWith("blob:")) URL.revokeObjectURL(src);
  }
}
