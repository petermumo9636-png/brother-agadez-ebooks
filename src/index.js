const BOOKS = {
  "better-man": "From a Man to a Better Man",
  "attraction-formula": "Attraction Formula",
  "limitless": "Limitless",
  "power-within": "The Power Is Within"
};

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" }
  });

async function createPayment(request, env) {
  let orderId;

  try {
    // CHECK SECRETS
    if (
      !env.SUPABASE_URL ||
      !env.SUPABASE_SERVICE_ROLE_KEY ||
      !env.CLEARQO_API_KEY
    ) {
      throw new Error("Missing Cloudflare environment secrets.");
    }

    // READ BOOK
    const body = await request.json();
    const bookId = body.bookId;

    if (!BOOKS[bookId]) {
      return json({
        success: false,
        error: "Invalid book selected."
      }, 400);
    }

    orderId = crypto.randomUUID();

    const supabaseHeaders = {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json",
      Prefer: "return=representation"
    };

    // CREATE PENDING PURCHASE
    const purchaseResponse = await fetch(
      `${env.SUPABASE_URL}/rest/v1/ebook_purchases`,
      {
        method: "POST",
        headers: supabaseHeaders,
        body: JSON.stringify({
          order_id: orderId,
          book_id: bookId,
          currency: "USD",
          amount: 10,
          payment_status: "pending"
        })
      }
    );

    if (!purchaseResponse.ok) {
      const details = await purchaseResponse.text();

      console.error(
        "SUPABASE ERROR:",
        purchaseResponse.status,
        details
      );

      return json({
        success: false,
        error: "Supabase database error",
        details
      }, 500);
    }

    // CREATE CLEARQO INVOICE
    const siteUrl = new URL(request.url).origin;

    const invoiceResponse = await fetch(
      "https://clearqo.com/wp-json/clearqo/v1/invoices",
      {
        method: "POST",
        headers: {
          "X-Api-Key": env.CLEARQO_API_KEY,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          amount: "10",
          currency: "USD",
          order_id: orderId,
          description: BOOKS[bookId],
          success_url: `${siteUrl}/payment-success.html`,
          cancel_url: `${siteUrl}/payment-cancelled.html`,
          webhook_url: `${siteUrl}/api/clearqo-webhook`
        })
      }
    );

    const invoiceText = await invoiceResponse.text();

    let invoice;

    try {
      invoice = JSON.parse(invoiceText);
    } catch {
      invoice = null;
    }

    if (!invoiceResponse.ok || !invoice?.checkout_url) {
      console.error(
        "CLEARQO ERROR:",
        invoiceResponse.status,
        invoiceText
      );

      await fetch(
        `${env.SUPABASE_URL}/rest/v1/ebook_purchases?order_id=eq.${encodeURIComponent(orderId)}`,
        {
          method: "PATCH",
          headers: supabaseHeaders,
          body: JSON.stringify({
            payment_status: "failed"
          })
        }
      );

      return json({
        success: false,
        error: "ClearQo invoice creation failed",
        details: invoiceText || "No response from ClearQo."
      }, 502);
    }

    // SAVE CLEARQO INVOICE ID
    const updateResponse = await fetch(
      `${env.SUPABASE_URL}/rest/v1/ebook_purchases?order_id=eq.${encodeURIComponent(orderId)}`,
      {
        method: "PATCH",
        headers: supabaseHeaders,
        body: JSON.stringify({
          clearqo_invoice_id: invoice.id
        })
      }
    );

    if (!updateResponse.ok) {
      const details = await updateResponse.text();

      console.error("DATABASE UPDATE ERROR:", details);

      return json({
        success: false,
        error: "Could not save invoice reference.",
        details
      }, 500);
    }

    return json({
      success: true,
      approvalUrl: invoice.checkout_url
    });

  } catch (error) {
    console.error("PAYMENT CREATION ERROR:", error.message);

    return json({
      success: false,
      error: error.message || "Payment creation failed."
    }, 500);
  }
}


// VERIFY CLEARQO WEBHOOK
async function verifyWebhook(request, env) {
  try {
    const rawBody = await request.text();

    const signature = request.headers.get(
      "X-Clearqo-Signature"
    );

    if (!signature || !env.CLEARQO_WEBHOOK_SECRET) {
      return new Response("Missing webhook signature or secret", {
        status: 400
      });
    }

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
    const received = parts.v1;

    if (
      !timestamp ||
      !received ||
      !/^[a-f0-9]{64}$/i.test(received) ||
      Math.abs(Date.now() / 1000 - Number(timestamp)) > 300
    ) {
      return new Response("Invalid webhook signature", {
        status: 401
      });
    }

    const encoder = new TextEncoder();

    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(env.CLEARQO_WEBHOOK_SECRET),
      {
        name: "HMAC",
        hash: "SHA-256"
      },
      false,
      ["sign"]
    );

    const signatureBytes = await crypto.subtle.sign(
      "HMAC",
      key,
      encoder.encode(`${timestamp}.${rawBody}`)
    );

    const expected = Array.from(
      new Uint8Array(signatureBytes)
    ).map(b => b.toString(16).padStart(2, "0")).join("");

    const a = encoder.encode(expected);
    const b = encoder.encode(received.toLowerCase());

    let difference = 0;

    for (let i = 0; i < a.length; i++) {
      difference |= a[i] ^ b[i];
    }

    if (difference !== 0) {
      return new Response("Invalid signature", {
        status: 401
      });
    }

    const event = JSON.parse(rawBody);

    if (event.type !== "invoice.paid") {
      return json({ received: true });
    }

    const invoiceId = event.data?.id;
    const orderId = event.data?.order_id;

    if (!invoiceId || !orderId) {
      return new Response("Missing invoice details", {
        status: 400
      });
    }

    // VERIFY PAYMENT DIRECTLY WITH CLEARQO
    const invoiceResponse = await fetch(
      `https://clearqo.com/wp-json/clearqo/v1/invoices/${encodeURIComponent(invoiceId)}`,
      {
        headers: {
          "X-Api-Key": env.CLEARQO_API_KEY
        }
      }
    );

    if (!invoiceResponse.ok) {
      throw new Error("Could not verify invoice with ClearQo.");
    }

    const invoice = await invoiceResponse.json();

    if (
      invoice.status !== "paid" ||
      invoice.order_id !== orderId
    ) {
      return new Response("Payment not verified", {
        status: 400
      });
    }

    // MARK PURCHASE AS PAID
    const updateResponse = await fetch(
      `${env.SUPABASE_URL}/rest/v1/ebook_purchases?order_id=eq.${encodeURIComponent(orderId)}&clearqo_invoice_id=eq.${encodeURIComponent(invoiceId)}&payment_status=eq.pending`,
      {
        method: "PATCH",
        headers: {
          apikey: env.SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          payment_status: "paid",
          txid: invoice.txid || null,
          paid_at: new Date().toISOString()
        })
      }
    );

    if (!updateResponse.ok) {
      throw new Error("Could not update purchase in Supabase.");
    }

    return json({ success: true });

  } catch (error) {
    console.error("WEBHOOK ERROR:", error.message);

    return new Response("Webhook processing failed", {
      status: 500
    });
  }
}


// MAIN WORKER
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/create-payment") {
      if (request.method !== "POST") {
        return new Response("Method not allowed", {
          status: 405
        });
      }

      return createPayment(request, env);
    }

    if (url.pathname === "/api/clearqo-webhook") {
      if (request.method !== "POST") {
        return new Response("Method not allowed", {
          status: 405
        });
      }

      return verifyWebhook(request, env);
    }

    return env.ASSETS.fetch(request);
  }
};
