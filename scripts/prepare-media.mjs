#!/usr/bin/env node
/**
 * Turns a movie or episode (usually an .mkv) into files Skyflix can play in a browser,
 * with every audio language and subtitle available in the player menu.
 *
 *   npm run prepare-media -- "D:\Downloads\Ex Machina (2015).mkv"
 *   npm run prepare-media -- "D:\Downloads\Ex Machina (2015).mkv" --audio=eng --h264
 *
 * Output (a new folder next to the input):
 *   Ex Machina (2015)/
 *     Ex Machina (2015).hin.mp4    video + main audio language
 *     Ex Machina (2015).eng.m4a    other audio languages
 *     Ex Machina (2015).eng.srt    subtitles
 *
 * Upload that folder into Skyflix/Movies (or the season folder of a series) on Google Drive.
 *
 * Options:
 *   --audio=<lang>  main audio language (3-letter code like eng, hin). Default: the file's first audio track.
 *   --h264          re-encode the video to H.264 so it plays in every browser (slow).
 *                   Without it, H.264/HEVC video is copied as-is (fast, no quality loss).
 *
 * Needs ffmpeg and ffprobe on PATH.
 */
import { spawnSync, spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const input = args.find((a) => !a.startsWith("--"));
const opt = (name) => args.find((a) => a.startsWith(`--${name}`))?.split("=")[1] ?? (args.includes(`--${name}`) ? true : undefined);

if (!input || !existsSync(input)) {
  console.error('Usage: npm run prepare-media -- "path\\to\\movie.mkv" [--audio=eng] [--h264]');
  process.exit(1);
}

const probe = spawnSync("ffprobe", ["-v", "error", "-show_streams", "-of", "json", input], { encoding: "utf8" });
if (probe.status !== 0) {
  console.error("ffprobe failed. Is ffmpeg installed?\n" + probe.stderr);
  process.exit(1);
}
const streams = JSON.parse(probe.stdout).streams;
const video = streams.find((s) => s.codec_type === "video" && !s.disposition?.attached_pic);
const audios = streams.filter((s) => s.codec_type === "audio");
const subs = streams.filter((s) => s.codec_type === "subtitle");
if (!video) {
  console.error("No video stream found.");
  process.exit(1);
}

const lang = (s) => (s.tags?.language && s.tags.language !== "und" ? s.tags.language.toLowerCase() : null);
const wanted = opt("audio");
const main = (typeof wanted === "string" && audios.find((a) => lang(a) === wanted.toLowerCase())) || audios[0];
const others = audios.filter((a) => a !== main);

const stem = path.basename(input, path.extname(input));
const outDir = path.join(path.dirname(input), stem);
mkdirSync(outDir, { recursive: true });
const used = new Set();
const name = (tag, ext) => {
  let base = tag ? `${stem}.${tag}` : stem;
  for (let n = 2; used.has(base + ext); n++) base = `${stem}.${tag ?? "audio"}${n}`;
  used.add(base + ext);
  return path.join(outDir, base + ext);
};

const ff = ["-hide_banner", "-y", "-i", input];
const plan = [];

// 1. video + main audio → MP4
const reencode = opt("h264") || !["h264", "hevc"].includes(video.codec_name);
ff.push("-map", `0:${video.index}`);
if (main) ff.push("-map", `0:${main.index}`);
ff.push(...(reencode ? ["-c:v", "libx264", "-crf", "20", "-preset", "medium", "-pix_fmt", "yuv420p"] : ["-c:v", "copy"]));
if (!reencode && video.codec_name === "hevc") ff.push("-tag:v", "hvc1");
if (main) ff.push(...(main.codec_name === "aac" && main.channels <= 2 ? ["-c:a", "copy"] : ["-c:a", "aac", "-b:a", "192k", "-ac", "2"]));
ff.push("-sn", "-dn", "-movflags", "+faststart");
const mp4 = name(main && lang(main), ".mp4");
ff.push(mp4);
plan.push(`${path.basename(mp4)}  (video ${reencode ? "→ H.264" : `${video.codec_name}, copied`}${main ? ` + ${lang(main) ?? "main"} audio` : ""})`);

// 2. other audio languages → .m4a
for (const a of others) {
  const out = name(lang(a), ".m4a");
  ff.push("-map", `0:${a.index}`, "-vn", "-sn", "-dn");
  ff.push(...(a.codec_name === "aac" && a.channels <= 2 ? ["-c:a", "copy"] : ["-c:a", "aac", "-b:a", "192k", "-ac", "2"]));
  ff.push(out);
  plan.push(`${path.basename(out)}  (audio)`);
}

// 3. text subtitles → .srt (picture-based ones can't be converted)
const TEXT_SUBS = ["subrip", "ass", "ssa", "mov_text", "webvtt", "text"];
for (const s of subs) {
  if (!TEXT_SUBS.includes(s.codec_name)) {
    console.warn(`Skipping subtitle track ${s.index} (${s.codec_name}): picture-based subtitles can't become text.`);
    continue;
  }
  const tag = [lang(s), s.disposition?.forced ? "forced" : null].filter(Boolean).join(".") || null;
  const out = name(tag, ".srt");
  ff.push("-map", `0:${s.index}`, "-c:s", "srt", out);
  plan.push(`${path.basename(out)}  (subtitles)`);
}

console.log(`\nCreating in: ${outDir}\n  ${plan.join("\n  ")}\n`);
if (!reencode && video.codec_name === "hevc") {
  console.log("Note: HEVC video is copied. It plays in Edge, Safari and Chrome on PCs with HEVC hardware support.");
  console.log("      If it doesn't play in your browser, run again with --h264.\n");
}

const run = spawn("ffmpeg", ff, { stdio: "inherit" });
run.on("exit", (code) => {
  if (code === 0) console.log(`\nDone. Upload the folder "${stem}" to your Skyflix/Movies folder on Google Drive.`);
  process.exit(code ?? 1);
});
