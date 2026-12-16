import { NextResponse } from "next/server";
import { getServerActor } from "@/lib/auth";
import { lmsStore } from "@/lib/lms-service";
import { getPrisma, isDatabaseConfigured } from "@/lib/db";

export async function GET() {
  const actor = await getServerActor();
  if (!actor.userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (isDatabaseConfigured()) {
    const rows = await getPrisma().notificationRecipient.findMany({
      where: { userId: actor.userId },
      orderBy: { createdAt: "desc" },
      take: 30,
    });
    const items = rows.map((n) => ({
      id: n.id,
      userId: n.userId,
      tag: n.tag,
      message: n.message,
      timeLabel: n.createdAt.toLocaleDateString("en-GB", { day: "2-digit", month: "short" }),
      read: Boolean(n.readAt),
    }));
    return NextResponse.json({
      items,
      unreadCount: items.filter((n) => !n.read).length,
    });
  }

  const items = lmsStore.notifications.filter((n) => n.userId === actor.userId);
  return NextResponse.json({
    items,
    unreadCount: items.filter((n) => !n.read).length,
  });
}

export async function PATCH(req: Request) {
  const actor = await getServerActor();
  if (!actor.userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = (await req.json().catch(() => ({}))) as { notificationId?: string };

  if (isDatabaseConfigured()) {
    const prisma = getPrisma();
    await prisma.notificationRecipient.updateMany({
      where: {
        userId: actor.userId,
        ...(body.notificationId ? { id: body.notificationId } : {}),
        readAt: null,
      },
      data: { readAt: new Date() },
    });
    const rows = await prisma.notificationRecipient.findMany({
      where: { userId: actor.userId },
      orderBy: { createdAt: "desc" },
      take: 30,
    });
    const items = rows.map((n) => ({
      id: n.id,
      userId: n.userId,
      tag: n.tag,
      message: n.message,
      timeLabel: n.createdAt.toLocaleDateString("en-GB", { day: "2-digit", month: "short" }),
      read: Boolean(n.readAt),
    }));
    return NextResponse.json({
      items,
      unreadCount: items.filter((n) => !n.read).length,
    });
  }

  for (const n of lmsStore.notifications) {
    if (n.userId !== actor.userId) continue;
    if (!body.notificationId || n.id === body.notificationId) {
      n.read = true;
    }
  }

  const items = lmsStore.notifications.filter((n) => n.userId === actor.userId);
  return NextResponse.json({
    items,
    unreadCount: items.filter((n) => !n.read).length,
  });
}
