import http from "k6/http";
import { check, sleep } from "k6";

// CRR Learn API Load Test (app/API load separate from CDN video bytes)
// Target stages per load-and-performance-testing.md: 100 -> 250 -> 500 -> 1,000 -> 1,500 VUs
export const options = {
  stages: [
    { duration: "1m", target: 100 },
    { duration: "2m", target: 250 },
    { duration: "2m", target: 500 },
    { duration: "3m", target: 1000 },
    { duration: "2m", target: 1500 },
    { duration: "1m", target: 0 },
  ],
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<500", "p(99)<1200"],
  },
};

const BASE_URL = __ENV.BASE_URL || "http://localhost:3000";

export default function runLoadTest() {
  const health = http.get(`${BASE_URL}/api/v1/health`);
  check(health, { "health 200": (r) => r.status === 200 });

  const catalog = http.get(`${BASE_URL}/api/v1/catalog/courses?dept=CSE`);
  check(catalog, { "catalog 200": (r) => r.status === 200 });

  const playback = http.post(
    `${BASE_URL}/api/v1/video/playback-authorizations`,
    JSON.stringify({ courseId: "course-cs301", lessonId: "l-104" }),
    { headers: { "Content-Type": "application/json" } },
  );
  check(playback, { "playback auth 200": (r) => r.status === 200 });

  sleep(1);
}
