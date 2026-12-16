import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json(
    { items: [], disabled: true, error: "Certification functionality is disabled." },
    { status: 410 },
  );
}

export async function POST() {
  return NextResponse.json(
    { error: "Certification functionality is disabled." },
    { status: 410 },
  );
}

export async function PATCH() {
  return NextResponse.json(
    { error: "Certification functionality is disabled." },
    { status: 410 },
  );
}
