import { NextResponse } from "next/server";
import { listPublishedCatalog } from "@/lib/repository";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const dept = searchParams.get("dept");
  const q = searchParams.get("q");

  const published = await listPublishedCatalog(dept, q);
  return NextResponse.json({ items: published, total: published.length });
}
