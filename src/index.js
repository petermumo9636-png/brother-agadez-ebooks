const BOOKS = {
  "better-man": "From a Man to a Better Man",
  "attraction-formula": "Attraction Formula",
  "limitless": "Limitless",
  "power-within": "The Power Is Within"
};

// Exact local prices supplied by the website owner.
// Countries not listed here pay $10 USD.
const COUNTRY_PRICES = {
  KE: ["KES", 100],
  UG: ["UGX", 3342.98],
  BI: ["BIF", 2306.75],
  TZ: ["TZS", 2114.53],
  NG: ["NGN", 1150.75],
  KM: ["KMF", 354.27],
  LS: ["LSL", 13.61],

  US: ["USD", 10],
  GB: ["GBP", 10.60],
  DE: ["EUR", 10.72],
  FR: ["EUR", 10.72],
  IT: ["EUR", 10.72],
  ES: ["EUR", 10.72],
  SG: ["SGD", 10],
  CA: ["CAD", 10.11],
  AU: ["AUD", 10.19],
  CN: ["CNY", 18.15],
  JP: ["JPY", 200.73],

  LA: ["LAK", 17409.68],
  UZ: ["UZS", 9386.91],
  KH: ["KHR", 3124.39],
  KR: ["KRW", 1035.35],
  KZ: ["KZT", 358.84],
  LK: ["LKR", 256.29],
  IN: ["INR", 90.85],
  KG: ["KGS", 67.24],
  TR: ["TRY", 39.34],
  UA: ["UAH", 34.86],
  UY: ["UYU", 32.03],
  TW: ["TWD", 25.37],
  MX: ["MXN", 15.24],
  BO: ["BOB", 10.13],
  TT: ["TTD", 5.22],
  BR: ["BRL", 9.39],
  BA: ["BAM", 8.10],
  BG: ["BGN", 5],
  AZ: ["AZN", 5.30],
  BN: ["BND", 9],
  BH: ["BHD", 10],
  KW: ["KWD", 10]
};

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store"
    }
  });

const SUPABASE_HEADERS = env => ({
  apikey: env.SUPABASE_SERVICE_ROLE_KEY,
  Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
  "Content-Type": "application/json"
});

// Get daily exchange rates.
// The API returns how much local currency equals 1 USD.
async function getExchangeRates() {
  const response = await fetch(
    "https://open.er-api.com/v6/latest/USD",
    {
      cf: {
        cacheTtl: 3600,
        cacheEverything: true
      }
    }
  );

  if (!response.ok) {
    throw new Error("Exchange rate service is unavailable.");
  }

  const data = await response.json();

  if (
    data.result !== "success" ||
    !data.rates ||
    !data.rates.USD
  ) {
    throw new Error("Invalid exchange rate response.");
  }

  return data.rates;
}

async function getCustomerPrice(countryCode) {
  const selected = COUNTRY_PRICES[countryCode];

  // Unlisted countries pay $10 USD.
  if (!selected) {
    return {
      countryCode,
      currency: "USD",
      localAmount: 10,
      usdAmount: 10
    };
  }

  const [currency, localAmount] = selected;

  if (currency === "USD") {
    return {
      countryCode,
      currency,
      localAmount,
      usdAmount: localAmount
    };
  }

  const rates = await getExchangeRates();
  const rate = rates[currency];

  if (!rate || !Number.isFinite(rate) || rate <= 0) {
    throw new Error(
      `Exchange rate unavailable for ${currency}.`
    );
  }

  const usdAmount = Math.ceil(
    (localAmount / rate) * 100
  ) / 100;

  if (!Number.isFinite(usdAmount) || usdAmount < 0.01) {
    throw new Error("Invalid converted payment amount.");
  }

  return {
    countryCode,
    currency,
    localAmount,
    usdAmount
  };
}

async function createPayment(request, env) {
  try {
    if (
      !env.SUPABASE_URL ||
      !env.SUPABASE_SERVICE_ROLE_KEY ||
      !env.CLEARQO_API_KEY
    ) {
      throw new Error(
        "A required server environment variable is missing."
      );
    }

    const body = await request.json();

    const bookId = body.bookId;

    // Validate ebook.
    if (!BOOKS[bookId]) {
      return json({
        success: false,
        error: "Invalid ebook selected."
      }, 400);
    }

    // Validate country code.
    const countryCode = String(
      body.countryCode || "US"
    ).toUpperCase();

    if (!/^[A-Z]{2}$/.test(countryCode)) {
      return json({
        success: false,
        error: "Invalid country code."
      }, 400);
    }

    // Calculate the trusted server-side price.
    const price = await getCustomerPrice(countryCode);

    const supabaseUrl = env.SUPABASE_URL.replace(/\/+$/, "");
    const orderId = crypto.randomUUID();

    // Create pending Supabase purchase.
    const purchaseResponse = await fetch(
      `${supabaseUrl}/rest/v1/ebook_purchases`,
      {
        method: "POST",
        headers: {
          ...SUPABASE_HEADERS(env),
          Prefer: "return=representation"
        },
        body: JSON.stringify({
          order_id: orderId,
          book_id: bookId,
          country_code: price.countryCode,
          currency: "USD",
          amount: price.usdAmount,
          payment_status: "pending"
        })
      }
    );

    if (!purchaseResponse.ok) {
      const details = await purchaseResponse.text();

      console.error(
        "SUPABASE INSERT ERROR:",
        purchaseResponse.status,
        details
      );

      throw new Error(
        "Could not save purchase information."
      );
    }

    // Create ClearQo invoice in USD.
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
          amount: price.usdAmount.toFixed(2),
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
      throw new Error("ClearQo returned an invalid response.");
    }

    if (
      !invoiceResponse.ok ||
      !invoice.checkout_url ||
      !invoice.id
    ) {
      console.error("CLEARQO ERROR:", invoiceText);
      throw new Error("Could not create ClearQo invoice.");
    }

    // Save invoice ID in Supabase.
    const updateResponse = await fetch(
      `${supabaseUrl}/rest/v1/ebook_purchases?order_id=eq.${encodeURIComponent(orderId)}`,
      {
        method: "PATCH",
        headers: SUPABASE_HEADERS(env),
        body: JSON.stringify({
          clearqo_invoice_id: invoice.id
        })
      }
    );

    if (!updateResponse.ok) {
      console.error(
        "INVOICE SAVE ERROR:",
        await updateResponse.text()
      );

      throw new Error("Could not save invoice information.");
    }

    return json({
      success: true,
      approvalUrl: invoice.checkout_url,
      countryCode: price.countryCode,
      localCurrency: price.currency,
      localAmount: price.localAmount,
      usdAmount: price.usdAmount
    });

  } catch (error) {
    console.error(
      "PAYMENT CREATION ERROR:",
      error.message
    );

    return json({
      success: false,
      error: error.message || "Payment creation failed."
    }, 500);
  }
}

async function verifyWebhook(request, env) {
  try {
    if (
      !env.CLEARQO_WEBHOOK_SECRET ||
      !env.CLEARQO_API_KEY ||
      !env.SUPABASE_URL ||
      !env.SUPABASE_SERVICE_ROLE_KEY
    ) {
      throw new Error("Webhook configuration is incomplete.");
    }

    const rawBody = await request.text();

    const signature = request.headers.get(
      "X-Clearqo-Signature"
    );

    if (!signature) {
      return new Response("Missing signature", {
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
      !/^\d+$/.test(timestamp) ||
      Math.abs(Date.now() / 1000 - Number(timestamp)) > 300
    ) {
      return new Response("Invalid signature", {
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
      encoder.encode(timestamp + "." + rawBody)
    );

    const expected = Array.from(
      new Uint8Array(signatureBytes)
    )
      .map(byte => byte.toString(16).padStart(2, "0"))
      .join("");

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
      return new Response("Missing invoice information", {
        status: 400
      });
    }

    // Verify payment directly with ClearQo.
    const invoiceResponse = await fetch(
      `https://clearqo.com/wp-json/clearqo/v1/invoices/${encodeURIComponent(invoiceId)}`,
      {
        headers: {
          "X-Api-Key": env.CLEARQO_API_KEY
        }
      }
    );

    if (!invoiceResponse.ok) {
      throw new Error("Could not verify ClearQo invoice.");
    }

    const invoice = await invoiceResponse.json();

    if (
      invoice.status !== "paid" ||
      invoice.order_id !== orderId ||
      invoice.id !== invoiceId
    ) {
      return new Response("Payment not verified", {
        status: 400
      });
    }

    const supabaseUrl = env.SUPABASE_URL.replace(/\/+$/, "");

    // Check that this invoice belongs to the stored USD purchase.
    const purchaseCheck = await fetch(
      `${supabaseUrl}/rest/v1/ebook_purchases?order_id=eq.${encodeURIComponent(orderId)}&clearqo_invoice_id=eq.${encodeURIComponent(invoiceId)}&payment_status=eq.pending&select=id,amount,currency`,
      {
        headers: SUPABASE_HEADERS(env)
      }
    );

    if (!purchaseCheck.ok) {
      throw new Error("Could not verify stored purchase.");
    }

    const purchases = await purchaseCheck.json();

    if (!Array.isArray(purchases) || purchases.length !== 1) {
      return new Response("Purchase not found or already processed", {
        status: 400
      });
    }

    const purchase = purchases[0];

    if (
      purchase.currency !== "USD" ||
      Math.abs(
        Number(purchase.amount) -
        Number(invoice.price_amount)
      ) > 0.001
    ) {
      return new Response("Invoice amount mismatch", {
        status: 400
      });
    }

    // Mark verified purchase as paid.
    const updateResponse = await fetch(
      `${supabaseUrl}/rest/v1/ebook_purchases?order_id=eq.${encodeURIComponent(orderId)}&clearqo_invoice_id=eq.${encodeURIComponent(invoiceId)}&payment_status=eq.pending`,
      {
        method: "PATCH",
        headers: SUPABASE_HEADERS(env),
        body: JSON.stringify({
          payment_status: "paid",
          txid: invoice.txid || null,
          paid_at: invoice.paid_at || new Date().toISOString()
        })
      }
    );

    if (!updateResponse.ok) {
      throw new Error("Supabase payment update failed.");
    }

    return json({ success: true });

  } catch (error) {
    console.error(
      "CLEARQO WEBHOOK ERROR:",
      error.message
    );

    return new Response("Webhook processing failed", {
      status: 500
    });
  }
}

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
