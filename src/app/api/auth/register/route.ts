import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { registerSchema } from "@/lib/validation/auth";
import { generateToken, hashToken, emailVerifyIdentifier, EMAIL_VERIFY_TTL_MS } from "@/lib/tokens";
import { isSuperAdmin } from "@/lib/roles";
import { sendMail, verifyEmailLink } from "@/lib/mail";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { name, email, password, phone } = parsed.data;

  const existing = await prisma.user.findUnique({ where: { email } });
  // sign-up does not prove who owns the address, and this one grants admin on login
  if (existing || isSuperAdmin(email)) {
    return NextResponse.json({ error: "อีเมลนี้ถูกใช้งานแล้ว" }, { status: 409 });
  }

  const hashed = await bcrypt.hash(password, 10);
  const user = await prisma.user.create({
    data: { name, email, password: hashed, phone, role: "CUSTOMER" },
    select: { id: true, name: true, email: true, role: true },
  });

  const rawToken = generateToken();
  await prisma.verificationToken.create({
    data: {
      identifier: emailVerifyIdentifier(email),
      token: hashToken(rawToken),
      expires: new Date(Date.now() + EMAIL_VERIFY_TTL_MS),
    },
  });
  await sendMail(email, "ยืนยันอีเมลของคุณ", `คลิกลิงก์เพื่อยืนยัน: ${verifyEmailLink(email, rawToken)}`);

  return NextResponse.json({ user }, { status: 201 });
}
