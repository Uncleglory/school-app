import { createCipheriv, createECDH, createHmac, createPrivateKey, randomBytes, sign } from "node:crypto";
import { db } from "@/lib/db";

type PushPayload = { title: string; body: string; url?: string; tag?: string };

function decode(value: string) {
  return Buffer.from(value.replace(/-/g, "+").replace(/_/g, "/"), "base64");
}
function encode(value: Buffer) {
  return value.toString("base64url");
}
function hmac(key: Buffer, data: Buffer | string) {
  return createHmac("sha256", key).update(data).digest();
}
function expand(prk: Buffer, info: Buffer, length: number) {
  let previous = Buffer.alloc(0);
  let output = Buffer.alloc(0);
  let counter = 1;
  while (output.length < length) {
    previous = hmac(prk, Buffer.concat([previous, info, Buffer.from([counter++])]));
    output = Buffer.concat([output, previous]);
  }
  return output.subarray(0, length);
}

function vapidToken(audience: string, publicKey: Buffer, privateKey: Buffer) {
  const x = encode(publicKey.subarray(1, 33));
  const y = encode(publicKey.subarray(33, 65));
  const d = encode(privateKey);
  const key = createPrivateKey({
    key: { kty: "EC", crv: "P-256", x, y, d },
    format: "jwk",
  });
  const header = encode(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const payload = encode(Buffer.from(JSON.stringify({
    aud: audience,
    exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60,
    sub: process.env.VAPID_SUBJECT || "mailto:talk2gloryschool@gmail.com",
  })));
  const input = `${header}.${payload}`;
  const signature = sign("sha256", Buffer.from(input), { key, dsaEncoding: "ieee-p1363" });
  return `${input}.${encode(signature)}`;
}

function encryptPayload(payload: PushPayload, userPublicKey: Buffer, authSecret: Buffer, vapidPublicKey: Buffer) {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  const serverPublicKey = ecdh.getPublicKey();
  const sharedSecret = ecdh.computeSecret(userPublicKey);
  const authPrk = hmac(authSecret, sharedSecret);
  const keyInfo = Buffer.concat([
    Buffer.from("WebPush: info\0", "utf8"),
    userPublicKey,
    serverPublicKey,
  ]);
  const ikm = expand(authPrk, keyInfo, 32);
  const salt = randomBytes(16);
  const prk = hmac(salt, ikm);
  const cek = expand(prk, Buffer.from("Content-Encoding: aes128gcm\0"), 16);
  const nonce = expand(prk, Buffer.from("Content-Encoding: nonce\0"), 12);
  const plaintext = Buffer.concat([Buffer.from(JSON.stringify(payload)), Buffer.from([2])]);
  const cipher = createCipheriv("aes-128-gcm", cek, nonce);
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);
  const recordSize = Buffer.alloc(4);
  recordSize.writeUInt32BE(4096);
  return Buffer.concat([salt, recordSize, Buffer.from([serverPublicKey.length]), serverPublicKey, encrypted]);
}

export async function sendPushToUser(userId: string, payload: PushPayload) {
  const publicValue = process.env.VAPID_PUBLIC_KEY;
  const privateValue = process.env.VAPID_PRIVATE_KEY;
  if (!publicValue || !privateValue) return { sent: 0, skipped: true };
  const publicKey = decode(publicValue);
  const privateKey = decode(privateValue);
  const subscriptions = await db.pushSubscription.findMany({
    where: { userId },
    select: { id: true, endpoint: true, p256dh: true, auth: true },
  });
  let sent = 0;
  await Promise.all(subscriptions.map(async (subscription) => {
    try {
      const endpoint = new URL(subscription.endpoint);
      const body = encryptPayload(payload, decode(subscription.p256dh), decode(subscription.auth), publicKey);
      const token = vapidToken(endpoint.origin, publicKey, privateKey);
      const response = await fetch(subscription.endpoint, {
        method: "POST",
        headers: {
          Authorization: `vapid t=${token}, k=${publicValue}`,
          "Content-Type": "application/octet-stream",
          "Content-Encoding": "aes128gcm",
          "Content-Length": String(body.length),
          TTL: "300",
          Urgency: "high",
        },
        body,
        signal: AbortSignal.timeout(8000),
      });
      if (response.ok) sent++;
      else if (response.status === 404 || response.status === 410) {
        await db.pushSubscription.deleteMany({ where: { id: subscription.id, userId } });
      } else {
        console.error("[web-push] provider rejected notification:", response.status);
      }
    } catch (error) {
      console.error("[web-push] delivery failed:", error);
    }
  }));
  return { sent, skipped: false };
}

export async function sendPushToUsers(userIds: string[], payload: PushPayload) {
  const uniqueIds = Array.from(new Set(userIds));
  const results = await Promise.all(uniqueIds.map((id) => sendPushToUser(id, payload)));
  return { sent: results.reduce((total, result) => total + result.sent, 0) };
}
