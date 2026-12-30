const crypto = require("crypto");

exports.handler = async function(event) {
if (event.httpMethod !== "POST") {
return { statusCode: 405, body: "Method not allowed" };
}

try {
const signature =
event.headers["x-clearqo-signature"];

const secret = process.env.CLEARQO_WEBHOOK_SECRET;
const apiKey = process.env.CLEARQO_API_KEY;
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!signature || !secret || !apiKey ||
    !supabaseUrl || !supabaseKey) {
  throw new Error("Missing webhook configuration");
}

const rawBody = event.isBase64Encoded
  ? Buffer.from(event.body, "base64").toString("utf8")
  : event.body;

const parts = Object.fromEntries(
  signature.split(",").map(part => {
    const index = part.indexOf("=");
    return [
      part.slice(0, index).trim(),
      part.slice(index + 1).trim()
    ];
  })
);

const timestamp = parts.t;
const receivedSignature = parts.v1;

if (!timestamp || !receivedSignature) {
  return { statusCode: 400, body: "Invalid signature header" };
}

if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) {
  return { statusCode: 400, body: "Expired signature" };
}

const expectedSignature = crypto
  .createHmac("sha256", secret)
  .update(timestamp + "." + rawBody)
  .digest("hex");

const received = Buffer.from(receivedSignature, "hex");
const expected = Buffer.from(expectedSignature, "hex");

if (
  received.length !== expected.length ||
  !crypto.timingSafeEqual(received, expected)
) {
  return { statusCode: 401, body: "Invalid signature" };
}

const webhook = JSON.parse(rawBody);

if (webhook.type !== "invoice.paid") {
  return {
    statusCode: 200,
    body: "Event received"
  };
}

const invoiceId = webhook.data?.id;
const orderId = webhook.data?.order_id;

if (!invoiceId || !orderId) {
  return { statusCode: 400, body: "Missing invoice details" };
}

// Recheck the invoice directly with ClearQo.
const invoiceResponse = await fetch(
  "https://clearqo.com/wp-json/clearqo/v1/invoices/" +
  encodeURIComponent(invoiceId),
  {
    headers: {
      "X-Api-Key": apiKey
    }
  }
);

if (!invoiceResponse.ok) {
  throw new Error("Could not verify invoice with ClearQo");
}

const invoice = await invoiceResponse.json();

if (
  invoice.status !== "paid" ||
  invoice.order_id !== orderId
) {
  return { statusCode: 400, body: "Payment not verified" };
}

// Update the matching purchase in Supabase.
const updateResponse = await fetch(
  supabaseUrl +
  "/rest/v1/ebook_purchases?order_id=eq." +
  encodeURIComponent(orderId),
  {
    method: "PATCH",
    headers: {
      "apikey": supabaseKey,
      "Authorization": "Bearer " + supabaseKey,
      "Content-Type": "application/json",
      "Prefer": "return=representation"
    },
    body: JSON.stringify({
      payment_status: "paid",
      txid: invoice.txid || null,
      paid_at: invoice.paid_at || new Date().toISOString()
    })
  }
);

if (!updateResponse.ok) {
  throw new Error("Could not update purchase record");
}

const updatedRows = await updateResponse.json();

if (!updatedRows.length) {
  throw new Error("No matching purchase was found");
}

return {
  statusCode: 200,
  body: JSON.stringify({ success: true })
};

} catch (error) {
console.error("ClearQo webhook error:", error);

return {
  statusCode: 500,
  body: "Webhook processing failed"
};

}
};
