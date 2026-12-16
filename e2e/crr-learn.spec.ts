import { test, expect } from "@playwright/test";

test.describe("CRR Learn Production Role Journeys", () => {
  test("Sign-in page renders single credential form without demo launchers", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("Sir C. R. Reddy College of Engineering")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Sign In$/i })).toBeVisible();
    await expect(page.getByText(/QUICK SYNTHETIC PANEL LAUNCHERS/i)).toHaveCount(0);
    await expect(page.getByText(/Verify a Certificate/i)).toHaveCount(0);
  });

  test("Unauthenticated direct access to /admin redirects back to /", async ({ page }) => {
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/$/);
  });

  test("Student logs in via credential form and explores catalog", async ({ page }) => {
    await page.goto("/");
    await page.getByPlaceholder("Enter your email address").fill("22b81a0512@sircrrengg.ac.in");
    await page.getByPlaceholder("Enter your password").fill("CrrStudent@2026");
    await page.getByRole("button", { name: /^Sign In$/i }).click();
    await expect(page).toHaveURL(/\/student/);
    await page.getByRole("button", { name: /Explore/i }).first().click();
    await expect(page.getByText("Explore CRR Course Catalog")).toBeVisible();
  });

  test("Teacher logs in via single form and authorizes video upload", async ({ page }) => {
    await page.goto("/");
    await page.getByPlaceholder("Enter your email address").fill("ksrinivas@sircrrengg.ac.in");
    await page.getByPlaceholder("Enter your password").fill("CrrTeacher@2026");
    await page.getByRole("button", { name: /^Sign In$/i }).click();
    await expect(page).toHaveURL(/\/teacher/);
    await page.getByRole("button", { name: /Video Library/i }).first().click();
    await page.getByRole("button", { name: /Authorize Direct Upload/i }).click();
    await expect(page.getByText(/DIRECT_BROWSER_TO_PROVIDER/i)).toBeVisible();
  });

  test("Admin logs in via single form and moderates courses & settings", async ({ page }) => {
    await page.goto("/");
    await page.getByPlaceholder("Enter your email address").fill("principal@sircrrengg.ac.in");
    await page.getByPlaceholder("Enter your password").fill("CrrAdmin@2026");
    await page.getByRole("button", { name: /^Sign In$/i }).click();
    await expect(page).toHaveURL(/\/admin/);
    await page.getByRole("button", { name: /Course Approvals/i }).first().click();
    await expect(page.getByText("CS308: Compiler Design")).toBeVisible();
  });
});
