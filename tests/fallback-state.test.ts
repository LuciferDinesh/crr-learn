import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { ActorContext } from "@/lib/rbac";

const blobMemory = new Map<string, string>();
const blobRawBytes = new Map<string, Uint8Array>();

vi.mock("@vercel/blob", () => ({
  put: async (pathname: string, body: string | Blob) => {
    if (typeof body === "string") {
      blobMemory.set(pathname, body);
    } else {
      blobRawBytes.set(pathname, new Uint8Array(await body.arrayBuffer()));
    }
    return { url: `https://blob.vercel-storage.com/${pathname}`, pathname };
  },
  get: async (urlOrPathname: string, options?: { headers?: Record<string, string> }) => {
    const pathname = urlOrPathname.replace("https://blob.vercel-storage.com/", "");
    const rawText = blobMemory.get(pathname);
    if (rawText !== undefined) {
      return {
        statusCode: 200,
        headers: new Headers({ "content-type": "application/json", "content-length": String(rawText.length) }),
        stream: new Blob([rawText]).stream(),
        blob: { contentType: "application/json" },
      };
    }
    const bytes = blobRawBytes.get(pathname);
    if (!bytes) return null;
    const range = options?.headers?.Range ?? options?.headers?.range;
    if (range) {
      const m = range.match(/bytes=(\d+)-(\d*)/);
      if (m) {
        const start = Number(m[1]);
        const end = m[2] ? Math.min(bytes.byteLength - 1, Number(m[2])) : bytes.byteLength - 1;
        const slice = bytes.subarray(start, end + 1);
        const copy = new Uint8Array(slice.byteLength);
        copy.set(slice);
        return {
          statusCode: 200,
          headers: new Headers({
            "content-type": "video/mp4",
            "content-length": String(copy.byteLength),
            "content-range": `bytes ${start}-${end}/${bytes.byteLength}`,
            "accept-ranges": "bytes",
          }),
          stream: new Blob([copy]).stream(),
          blob: { contentType: "video/mp4" },
        };
      }
    }
    return {
      statusCode: 200,
      headers: new Headers({
        "content-type": "video/mp4",
        "content-length": String(bytes.byteLength),
        "accept-ranges": "bytes",
      }),
      stream: new Blob([new Uint8Array(bytes)]).stream(),
      blob: { contentType: "video/mp4" },
    };
  },
}));

const adminActor: ActorContext = {
  userId: "user-admin-1",
  email: "principal@sircrrengg.ac.in",
  fullName: "Dr. K. Ramesh",
  departmentCode: "CSE",
  roles: ["COLLEGE_ADMIN"],
  assignedCourseIds: [],
  enrolledCourseIds: [],
  scopedDepartmentCodes: ["CSE"],
};

vi.mock("@/lib/auth", () => ({
  AUTH_SESSION_COOKIE: "crr_session",
  getServerActor: async () => adminActor,
}));

import { lmsStore } from "@/lib/lms-service";
import { GET as getAdminUsers, POST as postAdminUser, PATCH as patchAdminUser } from "@/app/api/v1/admin/users/route";
import { POST as postLogin } from "@/app/api/v1/auth/login/route";
import { POST as postRevokeSessions } from "@/app/api/v1/auth/revoke-sessions/route";
import { PUT as putBlobComplete } from "@/app/api/v1/video/blob-upload/route";
import { POST as postPlaybackAuth } from "@/app/api/v1/video/playback-authorizations/route";
import { GET as getMediaStream } from "@/app/api/v1/video/media/[assetId]/route";

describe("Cross-Lambda Blob Fallback Persistence for All Users", () => {
  const originalUsers = lmsStore.users.map((u) => ({ ...u, activeSessionIds: [...u.activeSessionIds] }));
  const prevToken = process.env.BLOB_READ_WRITE_TOKEN;
  const prevFlag = process.env.CRR_ENABLE_BLOB_FALLBACK_IN_TEST;

  beforeEach(() => {
    blobMemory.clear();
    lmsStore.users = originalUsers.map((u) => ({ ...u, activeSessionIds: [] }));
    process.env.BLOB_READ_WRITE_TOKEN = "vercel_blob_rw_test";
    process.env.CRR_ENABLE_BLOB_FALLBACK_IN_TEST = "1";
  });

  afterEach(() => {
    lmsStore.users = originalUsers.map((u) => ({ ...u, activeSessionIds: [...u.activeSessionIds] }));
    if (prevToken === undefined) delete process.env.BLOB_READ_WRITE_TOKEN;
    else process.env.BLOB_READ_WRITE_TOKEN = prevToken;
    if (prevFlag === undefined) delete process.env.CRR_ENABLE_BLOB_FALLBACK_IN_TEST;
    else process.env.CRR_ENABLE_BLOB_FALLBACK_IN_TEST = prevFlag;
  });

  it("persists newly created user across simulated serverless cold starts and supports edit, login, and session revocation", async () => {
    // Lambda A creates Teacher
    const createRes = await postAdminUser(
      new Request("http://localhost/api/v1/admin/users", {
        method: "POST",
        body: JSON.stringify({
          fullName: "Teacher",
          email: "trivikramdinesh@gmail.com",
          rollOrEmpId: "002",
          role: "TEACHER",
          departmentCode: "CSC",
          password: "InitialPass@123",
        }),
      }),
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { user: { id: string } };

    // Simulate Lambda B cold start: wipe in-memory store back to startup 5 users
    lmsStore.users = originalUsers.map((u) => ({ ...u, activeSessionIds: [] }));

    // Lambda B lists users and sees Teacher
    const listRes = await getAdminUsers();
    expect(listRes.status).toBe(200);
    const listed = (await listRes.json()) as { items: Array<{ id: string; email: string }> };
    expect(listed.items.some((u) => u.id === created.user.id)).toBe(true);

    // Simulate Lambda C cold start: wipe memory again and PATCH Teacher's name, email & password
    lmsStore.users = originalUsers.map((u) => ({ ...u, activeSessionIds: [] }));
    const patchRes = await patchAdminUser(
      new Request("http://localhost/api/v1/admin/users", {
        method: "PATCH",
        body: JSON.stringify({
          userId: created.user.id,
          fullName: "Prof. Trivikram Dinesh",
          email: "trivikram.updated@gmail.com",
          newPassword: "Dinesh@7902",
        }),
      }),
    );
    expect(patchRes.status).toBe(200);

    // Simulate Lambda D cold start: log in with updated email + password
    lmsStore.users = originalUsers.map((u) => ({ ...u, activeSessionIds: [] }));
    const loginRes = await postLogin(
      new Request("http://localhost/api/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: "trivikram.updated@gmail.com",
          password: "Dinesh@7902",
        }),
      }),
    );
    expect(loginRes.status).toBe(200);

    // Simulate Lambda E cold start: revoke sessions for the created user
    lmsStore.users = originalUsers.map((u) => ({ ...u, activeSessionIds: [] }));
    const revokeRes = await postRevokeSessions(
      new Request("http://localhost/api/v1/auth/revoke-sessions", {
        method: "POST",
        body: JSON.stringify({ userId: created.user.id }),
      }),
    );
    expect(revokeRes.status).toBe(200);
    const revoked = (await revokeRes.json()) as { revokedCount: number };
    expect(revoked.revokedCount).toBe(1);
  });

  it("completes private Blob video upload synchronously and streams HTTP 206 byte ranges", async () => {
    const sampleVideo = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 109, 112, 52, 50]);
    blobRawBytes.set("crr-videos/vid_l-104/demo.mp4", sampleVideo);

    const compRes = await putBlobComplete(
      new Request("http://localhost/api/v1/video/blob-upload", {
        method: "PUT",
        body: JSON.stringify({
          courseId: "course-cs301",
          lessonId: "l-104",
          assetId: "vid_l-104",
          blobUrl: "https://blob.vercel-storage.com/crr-videos/vid_l-104/demo.mp4",
          pathname: "crr-videos/vid_l-104/demo.mp4",
          fileName: "demo.mp4",
          mimeType: "video/mp4",
          sizeBytes: sampleVideo.byteLength,
        }),
      }),
    );
    expect(compRes.status).toBe(200);

    const playRes = await postPlaybackAuth(
      new Request("http://localhost/api/v1/video/playback-authorizations", {
        method: "POST",
        body: JSON.stringify({ courseId: "course-cs301", lessonId: "l-104" }),
      }),
    );
    expect(playRes.status).toBe(200);
    const playJson = (await playRes.json()) as { streamUrl: string; hasUploadedMedia: boolean };
    expect(playJson.hasUploadedMedia).toBe(true);

    const rangeRes = await getMediaStream(
      new Request(`http://localhost${playJson.streamUrl}`, {
        headers: { range: "bytes=0-3" },
      }),
      { params: Promise.resolve({ assetId: "vid_l-104" }) },
    );
    expect(rangeRes.status).toBe(206);
    expect(rangeRes.headers.get("content-range")).toBe(`bytes 0-3/${sampleVideo.byteLength}`);
    expect(rangeRes.headers.get("accept-ranges")).toBe("bytes");
  });
});
