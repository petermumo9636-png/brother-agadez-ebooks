// ============================================
// BROTHER AGADEZ EBOOKS
// SECURE COUNTRY PRICING
// CLEARQO + SUPABASE
// ============================================

const BOOKS = {
  "better-man": "From a Man to a Better Man",
  "attraction-formula": "Attraction Formula",
  "limitless": "Limitless",
  "power-within": "The Power Is Within"
};

// ============================================
// ORIGINAL LOCAL CURRENCY PRICES
// ============================================

const COUNTRY_PRICES = {
  KE: ["KES", 131, 2],

  UG: ["UGX", 3342.98, 0],
  BI: ["BIF", 2306.75, 0],
  TZ: ["TZS", 2114.53, 0],
  NG: ["NGN", 1150.75, 2],
  KM: ["KMF", 354.27, 0],
  LS: ["LSL", 13.61, 2],

  US: ["USD", 10, 2],

  DE: ["EUR", 10.72, 2],
  FR: ["EUR", 10.72, 2],
  IT: ["EUR", 10.72, 2],
  ES: ["EUR", 10.72, 2],

  GB: ["GBP", 10.60, 2],
  SG: ["SGD", 10, 2],
  CA: ["CAD", 10.11, 2],
  AU: ["AUD", 10.19, 2],
  CN: ["CNY", 18.15, 2],
  JP: ["JPY", 200.73, 0],
  LA: ["LAK", 17409.68, 0],
  UZ: ["UZS", 9386.91, 0],
  KH: ["KHR", 3124.39, 0],
  KR: ["KRW", 1035.35, 0],
  KZ: ["KZT", 358.84, 0],
  LK: ["LKR", 256.29, 2],
  IN: ["INR", 90.85, 2],
  KG: ["KGS", 67.24, 2],
  TR: ["TRY", 39.34, 2],
  UA: ["UAH", 34.86, 2],
  UY: ["UYU", 32.03, 2],
  TW: ["TWD", 25.37, 2],
  MX: ["MXN", 15.24, 2],
  BO: ["BOB", 10.13, 2],
  TT: ["TTD", 5.22, 2],
  BR: ["BRL", 9.39, 2],
  BA: ["BAM", 8.10, 2],
  BG: ["BGN", 5, 2],
  AZ: ["AZN", 5.30, 2],
  BN: ["BND", 9, 2],
  BH: ["BHD", 10, 3],
  KW: ["KWD", 10, 3]
};

// ============================================
// HELPERS
// ============================================

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store"
    }
  });
}

function supabaseHeaders(env) {
  return {
    apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    "Content-Type": "application/json"
  };
}

// ============================================
// VERIFIED COUNTRY
// CLOUDFLARE DETECTS COUNTRY FROM IP
// ============================================

function getVerifiedCountry(request) {
  const code = request.cf?.country;

  if (
    typeof code === "string" &&
    /^[A-Z]{2}$/.test(code.toUpperCase())
  ) {
    return code.toUpperCase();
  }

  return "OTHER";
}

// ============================================
// EXCHANGE RATES
// ============================================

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
    throw new Error("Could not retrieve exchange rates.");
  }

  const data = await response.json();

  if (data.result !== "success" || !data.rates) {
    throw new Error("Invalid exchange rate response.");
  }

  return data.rates;
}

// ============================================
// COUNTRY PRICE CALCULATION
// ============================================

async function getCountryPrice(countryCode) {
  const code = String(countryCode || "OTHER").toUpperCase();

  const country = COUNTRY_PRICES[code];

  // Countries without special prices pay $10.
  if (!country) {
    return {
      countryCode: code === "OTHER" ? "OTHER" : code,
      localCurrency: "USD",
      localAmount: 10,
      usdAmount: 10,
      currency: "USD"
    };
  }

  const [currency, originalAmount, decimals] = country;

  if (currency === "USD") {
    return {
      countryCode: code,
      localCurrency: currency,
      localAmount: originalAmount,
      usdAmount: originalAmount,
      currency: "USD"
    };
  }

  const rates = await getExchangeRates();
  const rate = rates[currency];

  if (!rate || rate <= 0) {
    throw new Error(
      `Exchange rate unavailable for ${currency}.`
    );
  }

  let localAmount = originalAmount;

  // Raise local price only if below $1.
  if (localAmount / rate < 1) {
    const multiplier = Math.pow(10, decimals);

    localAmount =
      Math.ceil(rate * multiplier) / multiplier;

    while (localAmount / rate < 1) {
      localAmount += 1 / multiplier;
    }
  }

  const usdAmount =
    Math.ceil((localAmount / rate) * 100) / 100;

  return {
    countryCode: code,
    localCurrency: currency,
    localAmount,
    usdAmount,
    currency: "USD"
  };
}

// ============================================
// CREATE PAYMENT
// ============================================

async function createPayment(request, env) {
  try {
    if (
      !env.SUPABASE_URL ||
      !env.SUPABASE_SERVICE_ROLE_KEY ||
      !env.CLEARQO_API_KEY
    ) {
      throw new Error("Payment configuration is incomplete.");
    }

    const body = await request.json();

    const bookId = body.bookId;

    if (!BOOKS[bookId]) {
      return json({
        success: false,
        error: "Invalid ebook selected."
      }, 400);
    }

    // IMPORTANT:
    // Ignore customer-supplied countryCode.
    const verifiedCountry = getVerifiedCountry(request);

    const price = await getCountryPrice(verifiedCountry);

    const orderId = crypto.randomUUID();

    const supabaseUrl =
      env.SUPABASE_URL.replace(/\/+$/, "");

    // ========================================
    // SAVE PENDING PURCHASE
    // ========================================

    const purchaseResponse = await fetch(
      `${supabaseUrl}/rest/v1/ebook_purchases`,
      {
        method: "POST",
        headers: {
          ...supabaseHeaders(env),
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

      console.error("SUPABASE INSERT ERROR:", details);

      throw new Error(
        "Could not save purchase. Please try again."
      );
    }

    // ========================================
    // CREATE CLEARQO INVOICE
    // ========================================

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

          success_url:
            `${siteUrl}/payment-success.html`,

          cancel_url:
            `${siteUrl}/payment-cancelled.html`,

          webhook_url:
            `${siteUrl}/api/clearqo-webhook`
        })
      }
    );

    const invoiceText = await invoiceResponse.text();

    let invoice;

    try {
      invoice = JSON.parse(invoiceText);
    } catch {
      throw new Error(
        "ClearQo returned an invalid response."
      );
    }

    if (
      !invoiceResponse.ok ||
      !invoice.checkout_url ||
      !invoice.id
    ) {
      console.error("CLEARQO ERROR:", invoiceText);

      throw new Error(
        invoice.message ||
        "Could not create ClearQo invoice."
      );
    }

    // ========================================
    // SAVE CLEARQO INVOICE ID
    // ========================================

    const updateResponse = await fetch(
      `${supabaseUrl}/rest/v1/ebook_purchases?order_id=eq.${encodeURIComponent(orderId)}`,
      {
        method: "PATCH",
        headers: supabaseHeaders(env),
        body: JSON.stringify({
          clearqo_invoice_id: invoice.id
        })
      }
    );

    if (!updateResponse.ok) {
      const details = await updateResponse.text();

      console.error("INVOICE SAVE ERROR:", details);

      throw new Error(
        "Could not save payment invoice."
      );
    }

    return json({
      success: true,
      approvalUrl: invoice.checkout_url,
      amount: price.usdAmount,
      currency: "USD",
      localAmount: price.localAmount,
      localCurrency: price.localCurrency,
      countryCode: price.countryCode
    });

  } catch (error) {
    console.error(
      "PAYMENT CREATION ERROR:",
      error.message
    );

    return json({
      success: false,
      error: error.message ||
        "Payment creation failed."
    }, 500);
  }
}

// ============================================
// GET VERIFIED COUNTRY PRICE
// ============================================

async function getPrice(request) {
  try {
    // Ignore the country query parameter.
    const verifiedCountry = getVerifiedCountry(request);

    const price = await getCountryPrice(verifiedCountry);

    return json({
      success: true,
      ...price
    });

  } catch (error) {
    console.error("PRICE ERROR:", error.message);

    return json({
      success: false,
      error: error.message
    }, 500);
  }
}

// ============================================
// VERIFY CLEARQO WEBHOOK
// ============================================

async function verifyWebhook(request, env) {
  try {
    if (
      !env.CLEARQO_WEBHOOK_SECRET ||
      !env.CLEARQO_API_KEY ||
      !env.SUPABASE_URL ||
      !env.SUPABASE_SERVICE_ROLE_KEY
    ) {
      throw new Error(
        "Webhook configuration is incomplete."
      );
    }

    const rawBody = await request.text();

    const signature = request.headers.get(
      "X-Clearqo-Signature"
    );

    if (!signature) {
      return new Response(
        "Missing signature",
        { status: 400 }
      );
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
      Math.abs(
        Date.now() / 1000 - Number(timestamp)
      ) > 300
    ) {
      return new Response(
        "Invalid signature",
        { status: 401 }
      );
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
      .map(byte =>
        byte.toString(16).padStart(2, "0")
      )
      .join("");

    const a = encoder.encode(expected);
    const b = encoder.encode(received.toLowerCase());

    let difference = 0;

    for (let i = 0; i < a.length; i++) {
      difference |= a[i] ^ b[i];
    }

    if (difference !== 0) {
      return new Response(
        "Invalid signature",
        { status: 401 }
      );
    }

    // ========================================
    // READ EVENT
    // ========================================

    const event = JSON.parse(rawBody);

    if (event.type !== "invoice.paid") {
      return json({ received: true });
    }

    const invoiceId = event.data?.id;
    const orderId = event.data?.order_id;

    if (!invoiceId || !orderId) {
      return new Response(
        "Missing invoice information",
        { status: 400 }
      );
    }

    // ========================================
    // VERIFY PAYMENT WITH CLEARQO
    // ========================================

    const invoiceResponse = await fetch(
      `https://clearqo.com/wp-json/clearqo/v1/invoices/${encodeURIComponent(invoiceId)}`,
      {
        headers: {
          "X-Api-Key": env.CLEARQO_API_KEY
        }
      }
    );

    if (!invoiceResponse.ok) {
      throw new Error(
        "Could not verify ClearQo invoice."
      );
    }

    const invoice = await invoiceResponse.json();

    if (
      invoice.status !== "paid" ||
      invoice.order_id !== orderId
    ) {
      return new Response(
        "Payment not verified",
        { status: 400 }
      );
    }

    // ========================================
    // FIND ORIGINAL PURCHASE
    // ========================================

    const supabaseUrl =
      env.SUPABASE_URL.replace(/\/+$/, "");

    const purchaseResponse = await fetch(
      `${supabaseUrl}/rest/v1/ebook_purchases?order_id=eq.${encodeURIComponent(orderId)}&select=order_id,amount,currency,payment_status,clearqo_invoice_id`,
      {
        headers: supabaseHeaders(env)
      }
    );

    if (!purchaseResponse.ok) {
      throw new Error(
        "Could not find original purchase."
      );
    }

    const purchases = await purchaseResponse.json();

    if (!purchases.length) {
      return new Response(
        "Purchase not found",
        { status: 404 }
      );
    }

    const purchase = purchases[0];

    if (
      purchase.clearqo_invoice_id !== invoiceId
    ) {
      return new Response(
        "Invoice does not match purchase",
        { status: 400 }
      );
    }

    // ========================================
    // MARK PURCHASE AS PAID
    // ========================================

    if (purchase.payment_status === "paid") {
      return json({
        success: true,
        message: "Payment already confirmed."
      });
    }

    const updateResponse = await fetch(
      `${supabaseUrl}/rest/v1/ebook_purchases?order_id=eq.${encodeURIComponent(orderId)}&clearqo_invoice_id=eq.${encodeURIComponent(invoiceId)}&payment_status=eq.pending`,
      {
        method: "PATCH",
        headers: supabaseHeaders(env),
        body: JSON.stringify({
          payment_status: "paid",
          txid: invoice.txid || null,
          paid_at:
            invoice.paid_at ||
            new Date().toISOString()
        })
      }
    );

    if (!updateResponse.ok) {
      const details = await updateResponse.text();

      console.error(
        "SUPABASE UPDATE ERROR:",
        details
      );

      throw new Error(
        "Could not update payment status."
      );
    }

    return json({
      success: true,
      message: "Payment verified successfully."
    });

  } catch (error) {
    console.error(
      "CLEARQO WEBHOOK ERROR:",
      error.message
    );

    return new Response(
      "Webhook processing failed",
      { status: 500 }
    );
  }
}

// ============================================
// MAIN WORKER
// ============================================

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/price") {
      if (request.method !== "GET") {
        return new Response(
          "Method not allowed",
          { status: 405 }
        );
      }

      return getPrice(request);
    }

    if (url.pathname === "/api/create-payment") {
      if (request.method !== "POST") {
        return new Response(
          "Method not allowed",
          { status: 405 }
        );
      }

      return createPayment(request, env);
    }

    if (url.pathname === "/api/clearqo-webhook") {
      if (request.method !== "POST") {
        return new Response(
          "Method not allowed",
          { status: 405 }
        );
      }

      return verifyWebhook(request, env);
    }

    return env.ASSETS.fetch(request);
  }
};
