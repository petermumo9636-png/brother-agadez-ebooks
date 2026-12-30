// ==========================================
// BROTHER AGADEZ EBOOKS
// CLEARQO PAYMENT CREATION
// ==========================================

const BOOKS = {
    "better-man": "From a Man to a Better Man",
    "attraction-formula": "Attraction Formula",
    "limitless": "Limitless",
    "power-within": "The Power Is Within"
};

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

function respond(statusCode, data) {
    return {
        statusCode,
        headers: {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Headers": "Content-Type",
            "Access-Control-Allow-Methods": "POST, OPTIONS"
        },
        body: JSON.stringify(data)
    };
}

exports.handler = async (event) => {

    if (event.httpMethod === "OPTIONS") {
        return respond(200, {});
    }

    if (event.httpMethod !== "POST") {
        return respond(405, {
            success: false,
            error: "Method not allowed"
        });
    }

    try {

        const apiKey = process.env.CLEARQO_API_KEY;
        const supabaseUrl = process.env.SUPABASE_URL;
        const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

        if (!apiKey || !supabaseUrl || !supabaseKey) {
            throw new Error("Payment configuration is incomplete.");
        }

        const input = JSON.parse(event.body || "{}");

        const bookId = String(input.bookId || "");
        const countryCode = String(
            input.countryCode || "OTHER"
        ).toUpperCase();

        if (!BOOKS[bookId]) {
            return respond(400, {
                success: false,
                error: "Invalid book selected."
            });
        }

        const selected = COUNTRY_PRICES[countryCode] ||
            ["USD", 10];

        const currency = selected[0];
        const localPrice = selected[1];

        // Convert local price to USD.

        const rateResponse = await fetch(
            "https://open.er-api.com/v6/latest/USD"
        );

        if (!rateResponse.ok) {
            throw new Error("Exchange rate service unavailable.");
        }

        const rates = await rateResponse.json();

        const exchangeRate = rates.rates[currency];

        if (!Number.isFinite(exchangeRate) ||
            exchangeRate <= 0) {
            throw new Error("Currency conversion unavailable.");
        }

        const usdAmount = Number(
            (localPrice / exchangeRate).toFixed(2)
        );

        if (!Number.isFinite(usdAmount) || usdAmount <= 0) {
            throw new Error("Invalid payment amount.");
        }

        const orderId = crypto.randomUUID();

        const siteUrl = process.env.URL;

        if (!siteUrl) {
            throw new Error("Website URL is not configured.");
        }

        // Create ClearQo invoice.

        const invoiceResponse = await fetch(
            "https://clearqo.com/wp-json/clearqo/v1/invoices",
            {
                method: "POST",

                headers: {
                    "X-Api-Key": apiKey,
                    "Content-Type": "application/json"
                },

                body: JSON.stringify({
                    amount: usdAmount.toFixed(2),
                    currency: "USD",
                    order_id: orderId,
                    description: BOOKS[bookId],
                    success_url:
                        `${siteUrl}/payment-success.html`,
                    cancel_url:
                        `${siteUrl}/payment-cancelled.html`,
                    webhook_url:
                        `${siteUrl}/.netlify/functions/clearqo-webhook`
                })
            }
        );

        const invoice = await invoiceResponse.json();

        if (!invoiceResponse.ok) {
            console.error("ClearQo error:", invoice);
            throw new Error(
                invoice.message || "Could not create payment invoice."
            );
        }

        if (!invoice.id || !invoice.checkout_url) {
            throw new Error("Invalid ClearQo invoice response.");
        }

        // Save pending purchase in Supabase.

        const databaseResponse = await fetch(
            `${supabaseUrl}/rest/v1/ebook_purchases`,
            {
                method: "POST",

                headers: {
                    "apikey": supabaseKey,
                    "Authorization": `Bearer ${supabaseKey}`,
                    "Content-Type": "application/json",
                    "Prefer": "return=minimal"
                },

                body: JSON.stringify({
                    book_id: bookId,
                    country_code: countryCode,
                    currency: "USD",
                    amount: usdAmount,
                    paypal_order_id: invoice.id,
                    payment_status: "pending"
                })
            }
        );

        if (!databaseResponse.ok) {
            console.error(
                "Database error:",
                await databaseResponse.text()
            );

            throw new Error(
                "Could not save purchase. Please try again."
            );
        }

        return respond(200, {
            success: true,
            orderID: orderId,
            invoiceID: invoice.id,
            approvalUrl: invoice.checkout_url,
            amount: invoice.amount_to_pay,
            currency: "USDT",
            book: BOOKS[bookId]
        });

    } catch (error) {

        console.error("Payment error:", error);

        return respond(500, {
            success: false,
            error: error.message ||
                "Payment could not be created."
        });
    }
};
