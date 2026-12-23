import { getAccessToken } from "./auth";

const API = "https://www.googleapis.com/drive/v3";
export const FOLDER_MIME = "application/vnd.google-apps.folder";

export type DriveFile = {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  createdTime?: string;
  modifiedTime?: string;
  hasThumbnail?: boolean;
  videoMediaMetadata?: { durationMillis?: string; width?: number; height?: number };
};

export type DriveNode = DriveFile & { children?: DriveNode[] };

export class DriveError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

/** Authenticated fetch against the Drive v3 API. */
export async function driveFetch(pathAndQuery: string, init: RequestInit = {}): Promise<Response> {
  const token = await getAccessToken();
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  return fetch(`${API}/${pathAndQuery}`, { ...init, headers, cache: "no-store" });
}

async function driveJson<T>(pathAndQuery: string): Promise<T> {
  const res = await driveFetch(pathAndQuery);
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new DriveError(`Drive API ${res.status}: ${body.error?.message ?? res.statusText}`, res.status);
  }
  return res.json() as Promise<T>;
}

const FILE_FIELDS =
  "id,name,mimeType,size,createdTime,modifiedTime,hasThumbnail,videoMediaMetadata(durationMillis,width,height)";

export async function getFile(id: string, fields = FILE_FIELDS): Promise<DriveFile> {
  return driveJson<DriveFile>(`files/${encodeURIComponent(id)}?fields=${encodeURIComponent(fields)}&supportsAllDrives=true`);
}

/** Every non-trashed item directly inside a folder (follows pagination). */
export async function listFolder(folderId: string): Promise<DriveFile[]> {
  const out: DriveFile[] = [];
  let pageToken: string | undefined;
  do {
    const params = new URLSearchParams({
      q: `'${folderId.replace(/'/g, "\\'")}' in parents and trashed = false`,
      fields: `nextPageToken, files(${FILE_FIELDS})`,
      pageSize: "1000",
      orderBy: "name_natural",
      supportsAllDrives: "true",
      includeItemsFromAllDrives: "true",
    });
    if (pageToken) params.set("pageToken", pageToken);
    const page = await driveJson<{ files: DriveFile[]; nextPageToken?: string }>(`files?${params}`);
    out.push(...page.files);
    pageToken = page.nextPageToken;
  } while (pageToken);
  return out;
}

/** Recursively lists a folder into a tree. */
export async function walkFolder(folderId: string, depth = 0, maxDepth = 8): Promise<DriveNode[]> {
  const items = await listFolder(folderId);
  return Promise.all(
    items.map(async (f): Promise<DriveNode> =>
      f.mimeType === FOLDER_MIME && depth < maxDepth ? { ...f, children: await walkFolder(f.id, depth + 1, maxDepth) } : f,
    ),
  );
}
