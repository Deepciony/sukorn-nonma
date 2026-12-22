import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { promptPayPayload } from "@/lib/promptpay";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const order = await prisma.order.findUnique({ where: { id }, include: { payment: true } });
  if (!order || order.userId !== session.user.id) {
    return NextResponse.json({ error: "ไม่พบออเดอร์" }, { status: 404 });
  }
  if (order.payment?.method !== "PROMPTPAY") {
    return NextResponse.json({ error: "ออเดอร์นี้ไม่ได้ชำระผ่าน PromptPay" }, { status: 400 });
  }

  const payload = promptPayPayload(Number(order.totalAmount));
  return NextResponse.json({ payload, amount: Number(order.totalAmount) });
}
