import { NextResponse } from "next/server";
import { put } from "@vercel/blob";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const MAX_SIZE = 5 * 1024 * 1024;

export async function POST(req: Request, { params }: { params: Promise<{ orderId: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { orderId } = await params;
  const order = await prisma.order.findUnique({ where: { id: orderId }, include: { payment: true } });
  if (!order || order.userId !== session.user.id) {
    return NextResponse.json({ error: "ไม่พบออเดอร์" }, { status: 404 });
  }
  if (!order.payment || order.payment.method !== "BANK_TRANSFER") {
    return NextResponse.json({ error: "ออเดอร์นี้ไม่ต้องแนบสลิป" }, { status: 400 });
  }

  const formData = await req.formData().catch(() => null);
  const file = formData?.get("slip");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "ไม่พบไฟล์สลิป" }, { status: 400 });
  }
  if (!file.type.startsWith("image/")) {
    return NextResponse.json({ error: "รองรับเฉพาะไฟล์รูปภาพ" }, { status: 400 });
  }
  if (file.size > MAX_SIZE) {
    return NextResponse.json({ error: "ไฟล์ต้องไม่เกิน 5MB" }, { status: 400 });
  }

  const blob = await put(`slips/${order.id}-${Date.now()}-${file.name}`, file, {
    access: "public",
    // The file is public, so its URL must not be guessable. The SDK default is false since v1.
    addRandomSuffix: true,
    token: process.env.BLOB_READ_WRITE_TOKEN,
  });

  const payment = await prisma.payment.update({
    where: { orderId: order.id },
    data: { slipImageUrl: blob.url, status: "PENDING" },
  });

  return NextResponse.json({ payment });
}
