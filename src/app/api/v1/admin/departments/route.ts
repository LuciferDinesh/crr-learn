import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerActor } from "@/lib/auth";
import { hasAnyRole } from "@/lib/rbac";
import { lmsStore } from "@/lib/lms-service";
import { getPrisma, isDatabaseConfigured } from "@/lib/db";
import { ensureFallbackStateLoaded, saveFallbackState } from "@/lib/fallback-state";
import { recordAuditEvent } from "@/lib/audit";

const createCategorySchema = z.object({
  name: z.string().trim().min(3).max(80),
});

export async function GET() {
  await ensureFallbackStateLoaded();

  if (isDatabaseConfigured()) {
    const prisma = getPrisma();
    const [depts, cats] = await Promise.all([
      prisma.department.findMany({
        include: {
          _count: { select: { courses: true, users: true } },
        },
        orderBy: { code: "asc" },
      }),
      prisma.category.findMany({ orderBy: { name: "asc" } }),
    ]);
    return NextResponse.json({
      departments: depts.map((d) => ({
        code: d.code,
        name: d.name,
        nba: d.nbaStatus,
        coursesCount: d._count.courses,
        studentsCount: d._count.users,
      })),
      categories: cats,
    });
  }

  return NextResponse.json({
    departments: lmsStore.departments,
    categories: lmsStore.categories,
  });
}

export async function POST(req: Request) {
  const requestId = crypto.randomUUID();
  const actor = await getServerActor();
  if (!hasAnyRole(actor, ["COLLEGE_ADMIN", "SUPER_ADMIN"])) {
    return NextResponse.json({ error: "Forbidden", requestId }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = createCategorySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid category name", requestId }, { status: 400 });
  }

  const slug = parsed.data.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  let category: { id: string; slug: string; name: string };

  if (isDatabaseConfigured()) {
    category = await getPrisma().category.upsert({
      where: { slug },
      update: { name: parsed.data.name },
      create: { slug, name: parsed.data.name },
    });
  } else {
    await ensureFallbackStateLoaded(true);
    category = {
      id: `cat-${crypto.randomBytes(3).toString("hex")}`,
      slug,
      name: parsed.data.name,
    };
    lmsStore.categories.push(category);
    await saveFallbackState();
  }

  recordAuditEvent({
    actorId: actor.userId,
    action: "CATEGORY_CREATED",
    resource: "Category",
    resourceId: category.id,
    outcome: "SUCCESS",
    requestId,
  });

  return NextResponse.json({ requestId, category }, { status: 201 });
}
