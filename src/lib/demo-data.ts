import type { Episode, Title } from "./types";

/**
 * Demo library: Blender Foundation open movies (CC BY) streamed from
 * Wikimedia Commons, plus a few short public test clips.
 * This gets replaced by the Google Drive catalog once the backend is wired up.
 */
const COMMONS = "https://upload.wikimedia.org/wikipedia/commons/transcoded";
const commons = (path: string, file: string) => ({
  src: `${COMMONS}/${path}/${file}/${file}.1080p.vp9.webm`,
  mime: "video/webm",
});
const clip = (src: string) => ({ src, mime: "video/mp4" });

function episode(showId: string, number: number, title: string, overview: string, src: string, still?: string): Episode {
  return { id: `${showId}-s1e${number}`, season: 1, number, title, overview, still, durationMin: 1, video: clip(src) };
}

export const DEMO_TITLES: Title[] = [
  {
    id: "sintel",
    type: "movie",
    title: "Sintel",
    tagline: "Some journeys cost more than you can carry.",
    overview:
      "A lone young woman crosses a harsh, wintry world searching for the baby dragon she once rescued, and learns what the search has cost her.",
    year: 2010,
    rating: "U/A 13+",
    durationMin: 15,
    genres: ["Animation", "Fantasy", "Adventure"],
    backdrop: "/demo/sintel.jpg",
    featured: true,
    addedAt: "2026-12-01",
    video: commons("f/f1", "Sintel_movie_4K.webm"),
  },
  {
    id: "tears-of-steel",
    type: "movie",
    title: "Tears of Steel",
    tagline: "To save the future, they have to fix one moment.",
    overview:
      "In a future Amsterdam overrun by giant robots, a group of scientists runs a desperate experiment to rewrite one heartbreaking moment from the past.",
    year: 2012,
    rating: "U/A 13+",
    durationMin: 12,
    genres: ["Sci-Fi", "Action"],
    backdrop: "/demo/tears-of-steel.jpg",
    featured: true,
    addedAt: "2026-12-10",
    video: commons("c/cb", "Tears_of_Steel_1080p.webm"),
  },
  {
    id: "big-buck-bunny",
    type: "movie",
    title: "Big Buck Bunny",
    tagline: "One gentle giant. Three bullies. No chance.",
    overview:
      "A kind, oversized rabbit's quiet morning in the meadow is ruined by three troublemaking rodents, so he plans a very elaborate revenge.",
    year: 2008,
    rating: "U",
    durationMin: 10,
    genres: ["Animation", "Comedy", "Family"],
    backdrop: "/demo/big-buck-bunny.jpg",
    featured: true,
    addedAt: "2026-11-18",
    video: {
      ...commons("c/c0", "Big_Buck_Bunny_4K.webm"),
      subtitles: [{ label: "English (SDH)", lang: "en", src: "/demo/big-buck-bunny.en.vtt" }],
    },
  },
  {
    id: "elephants-dream",
    type: "movie",
    title: "Elephants Dream",
    overview:
      "Two men wander through an endless machine that keeps changing shape. One thinks it is a marvel. The other is starting to think it is a cage.",
    year: 2006,
    rating: "U/A 7+",
    durationMin: 11,
    genres: ["Animation", "Sci-Fi", "Mystery"],
    backdrop: "/demo/elephants-dream.jpg",
    addedAt: "2026-10-02",
    video: commons("a/a2", "Elephants_Dream_%282006%29.webm"),
  },
  {
    id: "short-cuts",
    type: "series",
    title: "Short Cuts",
    tagline: "Ten seconds is plenty.",
    overview:
      "A series of tiny films: drifting jellyfish, a flower opening, a sunny meadow, a snowy ridge. Each one is over before your popcorn is.",
    year: 2026,
    rating: "U",
    genres: ["Shorts", "Nature"],
    backdrop: "/demo/short-cuts.jpg",
    addedAt: "2026-12-18",
    seasons: [
      {
        number: 1,
        episodes: [
          episode("short-cuts", 1, "Drift", "Jellyfish pulse through blue water.", "https://test-videos.co.uk/vids/jellyfish/mp4/h264/720/Jellyfish_720_10s_1MB.mp4"),
          episode("short-cuts", 2, "Bloom", "A flower opens, sped up.", "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4"),
          episode("short-cuts", 3, "Meadow", "Morning in the meadow, before the trouble starts.", "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/720/Big_Buck_Bunny_720_10s_1MB.mp4", "/demo/short-cuts.jpg"),
          episode("short-cuts", 4, "Ember", "A lone traveller on a snowy ridge.", "https://test-videos.co.uk/vids/sintel/mp4/h264/720/Sintel_720_10s_1MB.mp4", "/demo/sc-sintel.jpg"),
        ],
      },
    ],
  },
];
