import crypto from "crypto";
import { describe, it, expect } from "vitest";
import { verifyWebhookSignature, issueShortLivedPlaybackToken } from "@/lib/video";
import { sanitizeAuditMetadata } from "@/lib/audit";

describe("Video Security & Audit Redaction", () => {
  it("accepts valid HMAC webhook signature and rejects forged ones", () => {
    const secret = "test-webhook-secret";
    const body = JSON.stringify({ eventId: "evt_1", eventType: "asset.ready" });
    const sig = crypto.createHmac("sha256", secret).update(body).digest("hex");

    expect(verifyWebhookSignature(body, sig, secret)).toBe(true);
    expect(verifyWebhookSignature(body, "00".repeat(32), secret)).toBe(false);
    expect(verifyWebhookSignature(body, "", secret)).toBe(false);
  });

  it("issues short-lived playback URL with signed token", () => {
    const pb = issueShortLivedPlaybackToken("l-104", "stu-1", "signing-secret", 600);
    expect(pb.hlsUrl).toContain("token=");
    expect(new Date(pb.expiresAt).getTime()).toBeGreaterThan(Date.now());
  });

  it("strips secrets and signed URLs from audit metadata", () => {
    const cleaned = sanitizeAuditMetadata({
      courseId: "course-cs301",
      signedUrl: "https://secret-url",
      token: "leak",
      password: "123",
    });
    expect(cleaned).toEqual({ courseId: "course-cs301" });
  });
});
