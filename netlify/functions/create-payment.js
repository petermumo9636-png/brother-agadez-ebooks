// ==========================================
// BROTHER AGADEZ EBOOKS
// PAYPAL PAYMENT CREATION
// ==========================================


// BOOK COLLECTION

const BOOKS = {
    "better-man": "From a Man to a Better Man",
    "attraction-formula": "Attraction Formula",
    "limitless": "Limitless",
    "power-within": "The Power Is Within"
};


// ==========================================
// COUNTRY PRICES
// These must match script.js
// ==========================================

const COUNTRY_PRICES = {

    KE: { currency: "KES", price: 100 },
    UG: { currency: "UGX", price: 3342.98 },
    BI: { currency: "BIF", price: 2306.75 },
    TZ: { currency: "TZS", price: 2114.53 },
    NG: { currency: "NGN", price: 1150.75 },
    KM: { currency: "KMF", price: 354.27 },
    LS: { currency: "LSL", price: 13.61 },

    US: { currency: "USD", price: 10 },
    GB: { currency: "GBP", price: 10.60 },
    DE: { currency: "EUR", price: 10.72 },
    FR: { currency: "EUR", price: 10.72 },
    IT: { currency: "EUR", price: 10.72 },
    ES: { currency: "EUR", price: 10.72 },

    SG: { currency: "SGD", price: 10 },
    CA: { currency: "CAD", price: 10.11 },
    AU: { currency: "AUD", price: 10.19 },
    CN: { currency: "CNY", price: 18.15 },
    JP: { currency: "JPY", price: 200.73 },

    LA: { currency: "LAK", price: 17409.68 },
    UZ: { currency: "UZS", price: 9386.91 },
    KH: { currency: "KHR", price: 3124.39 },
    KR: { currency: "KRW", price: 1035.35 },
    KZ: { currency: "KZT", price: 358.84 },
    LK: { currency: "LKR", price: 256.29 },
    IN: { currency: "INR", price: 90.85 },
    KG: { currency: "KGS", price: 67.24 },
    TR: { currency: "TRY", price: 39.34 },
    UA: { currency: "UAH", price: 34.86 },
    UY: { currency: "UYU", price: 32.03 },
    TW: { currency: "TWD", price: 25.37 },
    MX: { currency: "MXN", price: 15.24 },
    BO: { currency: "BOB", price: 10.13 },
    TT: { currency: "TTD", price: 5.22 },
    BR: { currency: "BRL", price: 9.39 },
    BA: { currency: "BAM", price: 8.10 },
    BG: { currency: "BGN", price: 5.00 },
    AZ: { currency: "AZN", price: 5.30 },
    BN: { currency: "BND", price: 9.00 },
    BH: { currency: "BHD", price: 10 },
    KW: { currency: "KWD", price: 10 }

};


// ==========================================
// PAYPAL CONFIGURATION
// ==========================================

const PAYPAL_ENV = process.env.PAYPAL_ENV || "sandbox";

const PAYPAL_API =
    PAYPAL_ENV === "live"
        ? "https://api-m.paypal.com"
        : "https://api-m.sandbox.paypal.com";


// ==========================================
// RESPONSE HELPER
// ==========================================

function response(statusCode, data) {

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


// ==========================================
// MAIN PAYMENT FUNCTION
// ==========================================

exports.handler = async (event) => {

    if (event.httpMethod === "OPTIONS") {
        return response(200, {});
    }

    if (event.httpMethod !== "POST") {
        return response(405, {
            success: false,
            error: "Method not allowed"
        });
    }


    try {

        // CHECK PAYPAL CREDENTIALS

        const clientId = process.env.PAYPAL_CLIENT_ID;
        const clientSecret = process.env.PAYPAL_CLIENT_SECRET;

        if (!clientId || !clientSecret) {
            throw new Error("PayPal credentials are missing");
        }


        // READ CUSTOMER REQUEST

        const requestData = JSON.parse(event.body || "{}");

        const countryCode =
            String(requestData.countryCode || "")
                .toUpperCase();

        const bookId = requestData.bookId;


        // VALIDATE BOOK

        if (!BOOKS[bookId]) {

            return response(400, {
                success: false,
                error: "Invalid book selected"
            });

        }


        // GET COUNTRY PRICE

        const selectedPrice = COUNTRY_PRICES[countryCode];

        let currency;
        let localPrice;

        if (selectedPrice) {

            currency = selectedPrice.currency;
            localPrice = selectedPrice.price;

        } else {

            currency = "USD";
            localPrice = 10;

        }


        // ==================================
        // CONVERT LOCAL PRICE TO USD
        // ==================================

        const rateResponse = await fetch(
            "https://open.er-api.com/v6/latest/USD"
        );

        if (!rateResponse.ok) {
            throw new Error("Exchange rate service unavailable");
        }

        const rateData = await rateResponse.json();

        if (
            rateData.result !== "success" ||
            typeof rateData.rates[currency] !== "number"
        ) {
            throw new Error("Exchange rate unavailable");
        }


        const exchangeRate = rateData.rates[currency];

        const usdAmount =
            Number((localPrice / exchangeRate).toFixed(2));


        if (
            !Number.isFinite(usdAmount) ||
            usdAmount <= 0
        ) {
            throw new Error("Invalid payment amount");
        }


        // ==================================
        // GET PAYPAL ACCESS TOKEN
        // ==================================

        const credentials = Buffer.from(
            `${clientId}:${clientSecret}`
        ).toString("base64");


        const tokenResponse = await fetch(
            `${PAYPAL_API}/v1/oauth2/token`,
            {
                method: "POST",

                headers: {
                    Authorization: `Basic ${credentials}`,
                    "Content-Type": "application/x-www-form-urlencoded"
                },

                body: "grant_type=client_credentials"
            }
        );


        const tokenData = await tokenResponse.json();


        if (!tokenResponse.ok) {
            throw new Error("PayPal authentication failed");
        }


        // ==================================
        // CREATE PAYPAL ORDER
        // ==================================

        const orderResponse = await fetch(
            `${PAYPAL_API}/v2/checkout/orders`,
            {
                method: "POST",

                headers: {
                    Authorization: `Bearer ${tokenData.access_token}`,
                    "Content-Type": "application/json"
                },

                body: JSON.stringify({

                    intent: "CAPTURE",

                    purchase_units: [
                        {
                            description: BOOKS[bookId],

                            custom_id: `${countryCode || "OTHER"}_${bookId}`,

                            amount: {
                                currency_code: "USD",
                                value: usdAmount.toFixed(2)
                            }
                        }
                    ],

                    payment_source: {
                        paypal: {
                            experience_context: {
                                brand_name: "Brother Agadez Ebooks",
                                user_action: "PAY_NOW",
                                return_url: `${process.env.URL}/payment-success.html`,
                                cancel_url: `${process.env.URL}/payment-cancelled.html`
                            }
                        }
                    }

                })

            }
        );


        const orderData = await orderResponse.json();


        if (!orderResponse.ok) {

            console.error("PayPal error:", orderData);

            throw new Error(
                orderData.message ||
                "Unable to create PayPal order"
            );

        }


        // ==================================
        // GET APPROVAL LINK
        // ==================================

        const approvalLink = orderData.links.find(
            link =>
                link.rel === "payer-action" ||
                link.rel === "approve"
        );


        if (!approvalLink) {
            throw new Error("PayPal approval link unavailable");
        }


        // ==================================
        // RETURN PAYMENT INFORMATION
        // ==================================

        return response(200, {

            success: true,

            orderID: orderData.id,

            approvalUrl: approvalLink.href,

            currency: currency,

            localPrice: localPrice,

            usdAmount: usdAmount,

            book: BOOKS[bookId]

        });


    } catch (error) {

        console.error("Payment error:", error);

        return response(500, {

            success: false,

            error: error.message ||
                "Payment could not be created"

        });

    }

};