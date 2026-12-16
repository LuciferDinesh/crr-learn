import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerActor } from "@/lib/auth";
import { hasAnyRole } from "@/lib/rbac";
import { lmsStore } from "@/lib/lms-service";
import { getPrisma, isDatabaseConfigured } from "@/lib/db";
import { ensureFallbackStateLoaded, saveFallbackState } from "@/lib/fallback-state";
import { recordAuditEvent } from "@/lib/audit";

const deptCodePattern = /^[A-Z0-9]{2,10}$/;

const createDepartmentSchema = z.object({
  entity: z.literal("department"),
  code: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine((v) => deptCodePattern.test(v), "Code must be 2–10 uppercase letters/numbers"),
  name: z.string().trim().min(3).max(120),
  nba: z.boolean().default(false),
});

const updateDepartmentSchema = z.object({
  entity: z.literal("department"),
  originalCode: z.string().trim().min(2).max(10).transform((v) => v.toUpperCase()),
  code: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine((v) => deptCodePattern.test(v), "Code must be 2–10 uppercase letters/numbers")
    .optional(),
  name: z.string().trim().min(3).max(120).optional(),
  nba: z.boolean().optional(),
});

const createCategorySchema = z.object({
  entity: z.literal("category").optional(),
  name: z.string().trim().min(2).max(80),
});

const updateCategorySchema = z.object({
  entity: z.literal("category"),
  id: z.string().min(1),
  name: z.string().trim().min(2).max(80),
});

const deleteSchema = z.discriminatedUnion("entity", [
  z.object({
    entity: z.literal("department"),
    code: z.string().trim().min(2).max(10).transform((v) => v.toUpperCase()),
  }),
  z.object({
    entity: z.literal("category"),
    id: z.string().min(1),
  }),
]);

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

  const enrichedDepts = lmsStore.departments.map((d) => {
    const liveCourses = lmsStore.courses.filter((c) => c.departmentCode === d.code).length;
    const liveStudents = lmsStore.users.filter(
      (u) => u.role === "STUDENT" && u.departmentCode === d.code,
    ).length;
    return {
      ...d,
      coursesCount: Math.max(liveCourses, d.coursesCount),
      studentsCount: Math.max(liveStudents, d.studentsCount),
    };
  });

  return NextResponse.json({
    departments: enrichedDepts,
    categories: lmsStore.categories,
  });
}

export async function POST(req: Request) {
  const requestId = crypto.randomUUID();
  const actor = await getServerActor();
  if (!hasAnyRole(actor, ["COLLEGE_ADMIN", "SUPER_ADMIN"])) {
    return NextResponse.json({ error: "Forbidden", requestId }, { status: 403 });
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (body?.entity === "department") {
    const parsed = createDepartmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid department payload", requestId, details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    if (isDatabaseConfigured()) {
      const prisma = getPrisma();
      const exists = await prisma.department.findUnique({ where: { code: parsed.data.code } });
      if (exists) {
        return NextResponse.json({ error: `Department ${parsed.data.code} already exists`, requestId }, { status: 409 });
      }
      const created = await prisma.department.create({
        data: {
          code: parsed.data.code,
          name: parsed.data.name,
          nbaStatus: parsed.data.nba,
        },
      });
      recordAuditEvent({
        actorId: actor.userId,
        action: "DEPARTMENT_CREATED",
        resource: "Department",
        resourceId: created.code,
        outcome: "SUCCESS",
        requestId,
      });
      return NextResponse.json(
        {
          requestId,
          department: {
            code: created.code,
            name: created.name,
            nba: created.nbaStatus,
            coursesCount: 0,
            studentsCount: 0,
          },
        },
        { status: 201 },
      );
    }

    await ensureFallbackStateLoaded(true);
    if (lmsStore.departments.some((d) => d.code.toUpperCase() === parsed.data.code)) {
      return NextResponse.json({ error: `Department ${parsed.data.code} already exists`, requestId }, { status: 409 });
    }
    const department = {
      code: parsed.data.code,
      name: parsed.data.name,
      regulation: "R23",
      nba: parsed.data.nba,
      coursesCount: 0,
      studentsCount: 0,
    };
    lmsStore.departments.push(department);
    await saveFallbackState();

    recordAuditEvent({
      actorId: actor.userId,
      action: "DEPARTMENT_CREATED",
      resource: "Department",
      resourceId: department.code,
      outcome: "SUCCESS",
      requestId,
    });
    return NextResponse.json({ requestId, department }, { status: 201 });
  }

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

export async function PATCH(req: Request) {
  const requestId = crypto.randomUUID();
  const actor = await getServerActor();
  if (!hasAnyRole(actor, ["COLLEGE_ADMIN", "SUPER_ADMIN"])) {
    return NextResponse.json({ error: "Forbidden", requestId }, { status: 403 });
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (body?.entity === "department") {
    const parsed = updateDepartmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid department update payload", requestId, details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    if (isDatabaseConfigured()) {
      const prisma = getPrisma();
      const existing = await prisma.department.findUnique({
        where: { code: parsed.data.originalCode },
      });
      if (!existing) {
        return NextResponse.json({ error: "Department not found", requestId }, { status: 404 });
      }
      const updated = await prisma.department.update({
        where: { id: existing.id },
        data: {
          ...(parsed.data.code ? { code: parsed.data.code } : {}),
          ...(parsed.data.name ? { name: parsed.data.name } : {}),
          ...(parsed.data.nba !== undefined ? { nbaStatus: parsed.data.nba } : {}),
        },
      });
      recordAuditEvent({
        actorId: actor.userId,
        action: "DEPARTMENT_UPDATED",
        resource: "Department",
        resourceId: updated.code,
        outcome: "SUCCESS",
        requestId,
      });
      return NextResponse.json({
        requestId,
        department: { code: updated.code, name: updated.name, nba: updated.nbaStatus },
      });
    }

    await ensureFallbackStateLoaded(true);
    const dept = lmsStore.departments.find((d) => d.code === parsed.data.originalCode);
    if (!dept) {
      return NextResponse.json({ error: "Department not found", requestId }, { status: 404 });
    }
    if (
      parsed.data.code &&
      parsed.data.code !== dept.code &&
      lmsStore.departments.some((d) => d.code === parsed.data.code)
    ) {
      return NextResponse.json({ error: `Department ${parsed.data.code} already exists`, requestId }, { status: 409 });
    }

    const oldCode = dept.code;
    if (parsed.data.code) dept.code = parsed.data.code;
    if (parsed.data.name) dept.name = parsed.data.name;
    if (parsed.data.nba !== undefined) dept.nba = parsed.data.nba;

    if (parsed.data.code && parsed.data.code !== oldCode) {
      for (const c of lmsStore.courses) {
        if (c.departmentCode === oldCode) c.departmentCode = parsed.data.code;
      }
      for (const u of lmsStore.users) {
        if (u.departmentCode === oldCode) u.departmentCode = parsed.data.code;
      }
    }
    await saveFallbackState();

    recordAuditEvent({
      actorId: actor.userId,
      action: "DEPARTMENT_UPDATED",
      resource: "Department",
      resourceId: dept.code,
      outcome: "SUCCESS",
      requestId,
    });
    return NextResponse.json({ requestId, department: dept });
  }

  const parsed = updateCategorySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid category update payload", requestId }, { status: 400 });
  }

  const slug = parsed.data.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  if (isDatabaseConfigured()) {
    const updated = await getPrisma().category.update({
      where: { id: parsed.data.id },
      data: { name: parsed.data.name, slug },
    });
    recordAuditEvent({
      actorId: actor.userId,
      action: "CATEGORY_UPDATED",
      resource: "Category",
      resourceId: updated.id,
      outcome: "SUCCESS",
      requestId,
    });
    return NextResponse.json({ requestId, category: updated });
  }

  await ensureFallbackStateLoaded(true);
  const category = lmsStore.categories.find((c) => c.id === parsed.data.id);
  if (!category) {
    return NextResponse.json({ error: "Category not found", requestId }, { status: 404 });
  }
  category.name = parsed.data.name;
  category.slug = slug;
  await saveFallbackState();

  recordAuditEvent({
    actorId: actor.userId,
    action: "CATEGORY_UPDATED",
    resource: "Category",
    resourceId: category.id,
    outcome: "SUCCESS",
    requestId,
  });
  return NextResponse.json({ requestId, category });
}

export async function DELETE(req: Request) {
  const requestId = crypto.randomUUID();
  const actor = await getServerActor();
  if (!hasAnyRole(actor, ["COLLEGE_ADMIN", "SUPER_ADMIN"])) {
    return NextResponse.json({ error: "Forbidden", requestId }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = deleteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid delete payload", requestId }, { status: 400 });
  }

  if (parsed.data.entity === "department") {
    const code = parsed.data.code;
    if (isDatabaseConfigured()) {
      const prisma = getPrisma();
      const dept = await prisma.department.findUnique({
        where: { code },
        include: { _count: { select: { courses: true, users: true } } },
      });
      if (!dept) {
        return NextResponse.json({ error: "Department not found", requestId }, { status: 404 });
      }
      if (dept._count.courses > 0 || dept._count.users > 0) {
        return NextResponse.json(
          { error: `Cannot delete ${code}: ${dept._count.courses} courses and ${dept._count.users} users are linked.`, requestId },
          { status: 409 },
        );
      }
      await prisma.department.delete({ where: { id: dept.id } });
    } else {
      await ensureFallbackStateLoaded(true);
      const exists = lmsStore.departments.some((d) => d.code === code);
      if (!exists) {
        return NextResponse.json({ error: "Department not found", requestId }, { status: 404 });
      }
      const linkedCourses = lmsStore.courses.filter((c) => c.departmentCode === code).length;
      const linkedUsers = lmsStore.users.filter((u) => u.departmentCode === code).length;
      if (linkedCourses > 0 || linkedUsers > 0) {
        return NextResponse.json(
          { error: `Cannot delete ${code}: ${linkedCourses} course(s) and ${linkedUsers} account(s) belong to this department.`, requestId },
          { status: 409 },
        );
      }
      lmsStore.departments = lmsStore.departments.filter((d) => d.code !== code);
      await saveFallbackState();
    }

    recordAuditEvent({
      actorId: actor.userId,
      action: "DEPARTMENT_DELETED",
      resource: "Department",
      resourceId: code,
      outcome: "SUCCESS",
      requestId,
    });
    return NextResponse.json({ ok: true, requestId, deletedCode: code });
  }

  const categoryId = parsed.data.id;
  if (isDatabaseConfigured()) {
    await getPrisma().category.delete({ where: { id: categoryId } });
  } else {
    await ensureFallbackStateLoaded(true);
    const before = lmsStore.categories.length;
    lmsStore.categories = lmsStore.categories.filter((c) => c.id !== categoryId);
    if (lmsStore.categories.length === before) {
      return NextResponse.json({ error: "Category not found", requestId }, { status: 404 });
    }
    await saveFallbackState();
  }

  recordAuditEvent({
    actorId: actor.userId,
    action: "CATEGORY_DELETED",
    resource: "Category",
    resourceId: categoryId,
    outcome: "SUCCESS",
    requestId,
  });
  return NextResponse.json({ ok: true, requestId, deletedId: categoryId });
}
