export type SubtitleTrack = {
  label: string;
  lang: string;
  /** URL to a .vtt or .srt file */
  src: string;
  /** marked default/forced in the file: shown automatically, like VLC does */
  default?: boolean;
};

export type AudioTrack = {
  label: string;
  lang: string;
  src: string;
  /** set for tracks pulled out of the video file on demand (played through MediaSource) */
  stream?: "audio/aac" | "audio/mpeg";
  /** why this track can't be played, if it can't */
  unavailable?: string;
  /** the file's default language: chosen automatically unless the viewer picked another */
  default?: boolean;
};

/** Everything the player needs to stream one file. */
export type VideoSource = {
  src: string;
  mime?: string;
  subtitles?: SubtitleTrack[];
  /** language of the audio inside the video file, e.g. "Hindi" */
  audioLabel?: string;
  /** its language code, e.g. "hi" */
  audioLang?: string;
  /** extra languages as separate audio files, played in sync with the video */
  audioTracks?: AudioTrack[];
  /** original file, when known; needed for downloads */
  file?: { name: string; size: number };
};

export type Episode = {
  id: string;
  season: number;
  number: number;
  title: string;
  overview?: string;
  still?: string;
  durationMin?: number;
  video: VideoSource;
};

export type Season = {
  number: number;
  episodes: Episode[];
};

export type Title = {
  id: string;
  type: "movie" | "series";
  title: string;
  tagline?: string;
  overview: string;
  year?: number;
  /** Maturity rating, e.g. "U/A 13+" */
  rating?: string;
  durationMin?: number;
  genres: string[];
  /** Landscape artwork (16:9) */
  backdrop?: string;
  /** Portrait artwork (2:3) */
  poster?: string;
  featured?: boolean;
  /** ISO date the title was added to the library */
  addedAt?: string;
  /** Movies only */
  video?: VideoSource;
  /** Series only */
  seasons?: Season[];
};

export type CatalogRow = {
  id: string;
  name: string;
  items: Title[];
};
