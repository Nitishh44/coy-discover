import { createHash, randomInt } from "node:crypto";
import { Redis } from "@upstash/redis";
import nodemailer from "nodemailer";
import { prisma } from "@/lib/prisma";
import {
  jsonNoStore,
  rateLimitResponse,
  readJsonObject,
} from "@/lib/auth/request";
import { checkAuthSignupLimit } from "@/lib/rate-limit";
import { getTrustedClientIp } from "@/lib/request-ip";

const OTP_TTL_SECONDS = 600; // 10 minutes

function hashOtp(email: string, otp: string): string {
  return createHash("sha256")
    .update(`${email.trim().toLowerCase()}:${otp}`, "utf8")
    .digest("hex");
}

function getRedis(): Redis | null {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  return new Redis({ url, token });
}

export async function POST(request: Request): Promise<Response> {
  const clientIp = getTrustedClientIp(request);
  if (!clientIp) {
    return jsonNoStore({ error: "Unable to send OTP right now." }, 503);
  }

  const limit = await checkAuthSignupLimit(clientIp);
  if (!limit.allowed) {
    return rateLimitResponse(limit.retryAfterSeconds);
  }

  const body = await readJsonObject(request);
  const email =
    typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return jsonNoStore({ error: "Please enter a valid email address." }, 400);
  }

  const existing = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  });
  if (existing) {
    return jsonNoStore(
      { error: "An account with this email already exists." },
      409,
    );
  }

  const redis = getRedis();
  if (!redis) {
    return jsonNoStore(
      { error: "OTP service unavailable (Redis not configured)." },
      503,
    );
  }

  const otp = String(randomInt(100000, 1000000));
  const otpKey = `roleswipe:signup-otp:${createHash("sha256").update(email, "utf8").digest("hex")}`;
  await redis.set(otpKey, hashOtp(email, otp), { ex: OTP_TTL_SECONDS });

  const gmailUser = process.env.GMAIL_USER;
  const gmailPass = process.env.GMAIL_APP_PASSWORD;

  if (!gmailUser || !gmailPass) {
    console.log(`[DEV OTP] ${email} -> ${otp}`);
    return jsonNoStore({ ok: true, devMode: true });
  }

  try {
    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: gmailUser,
        pass: gmailPass,
      },
    });

    await transporter.sendMail({
      from: `"RoleSwipe by Nitish Gupta" <${gmailUser}>`,
      to: email,
      subject: `${otp} is your RoleSwipe verification code`,
      html: `
        <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;color:#292725;">
          <h2 style="margin-bottom:4px;">Verify your email</h2>
          <p style="margin-top:0;color:#6b635c;font-size:14px;">
            Hi there, welcome to <strong>RoleSwipe</strong>. Use the code below to complete your signup. It expires in 10 minutes.
          </p>
          <div style="font-size:28px;font-weight:bold;letter-spacing:6px;background:#fff0ed;color:#c84e5d;padding:14px 20px;border-radius:12px;display:inline-block;margin:12px 0;">
            ${otp}
          </div>
          <p style="font-size:12px;color:#8a827b;margin-top:16px;">
            If you didn't request this, you can safely ignore this email.
          </p>
          <hr style="border:none;border-top:1px solid #eee5df;margin:18px 0;" />
          <p style="font-size:12px;color:#8a827b;margin:0;">
            Sent by <strong>RoleSwipe</strong> · Built by <strong>Nitish Gupta</strong>
          </p>
        </div>
      `,
    });

    return jsonNoStore({ ok: true });
  } catch (error) {
    console.error("[GMAIL OTP ERROR]", error);
    return jsonNoStore({ error: "Failed to send verification email." }, 502);
  }
}