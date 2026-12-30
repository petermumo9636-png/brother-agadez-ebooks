const crypto = require("crypto");

exports.handler = async function(event) {
  if (event.httpMethod !== "POST") {
    return {
      statusCode: 405,
      body: "Method not allowed"
    };
  }

  try {
    const signatureHeader =
      event.headers["x-clearqo-signature"] ||
      event.headers["X-Clearqo-Signature"];

    if (!signatureHeader || !event.body) {
      return {
        statusCode: 400,
        body: "Missing signature or body"
      };
    }

    const parts = Object.fromEntries(
      signatureHeader.split(",").map(part => {
        const [key, value] = part.trim().split("=");
        return [key, value];
      })
    );

    const timestamp = parts.t;
    const receivedSignature = parts.v1;
    const secret = process.env.CLEARQO_WEBHOOK_SECRET;

    if (!timestamp || !receivedSignature || !secret) {
      return {
        statusCode: 400,
        body: "Invalid webhook configuration"
      };
    }

    if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) {
      return {
        statusCode: 400,
        body: "Expired signature"
      };
    }

    const rawBody = event.isBase64Encoded
      ? Buffer.from(event.body, "base64")
      : Buffer.from(event.body, "utf8");

    const expectedSignature = crypto
      .createHmac("sha256", secret)
      .update(timestamp + "." + rawBody.toString("utf8"))
      .digest("hex");

    const received = Buffer.from(receivedSignature, "hex");
    const expected = Buffer.from(expectedSignature, "hex");

    if (
      received.length !== expected.length ||
      !crypto.timingSafeEqual(received, expected)
    ) {
      return {
        statusCode: 401,
        body: "Invalid signature"
      };
    }

    const webhook = JSON.parse(rawBody.toString("utf8"));

    console.log("Verified ClearQo event:", webhook.type);

    return {
      statusCode: 200,
      body: JSON.stringify({
        success: true,
        received: true
      })
    };

  } catch (error) {
    console.error("Webhook error:", error);

    return {
      statusCode: 500,
      body: "Webhook processing failed"
    };
  }
};
