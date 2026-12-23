/* shared by the server and the browser */

/** Browsers play Matroska that contains web codecs, but only when it is labelled WebM. */
export function playableMime(mime: string, name: string): string {
  if (/matroska|x-mkv/i.test(mime) || /\.mkv$/i.test(name)) return "video/webm";
  if (/\.m4v$/i.test(name) || mime === "video/x-m4v") return "video/mp4";
  if (/\.m4a$/i.test(name)) return "audio/mp4";
  if (/\.(opus|oga|ogg)$/i.test(name)) return "audio/ogg";
  if (/\.mp3$/i.test(name)) return "audio/mpeg";
  if (/\.aac$/i.test(name)) return "audio/aac";
  return mime || "application/octet-stream";
}
