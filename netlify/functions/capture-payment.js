// ==========================================
// BROTHER AGADEZ EBOOKS
// PAYPAL PAYMENT CAPTURE
// ==========================================

const PAYPAL_ENV = process.env.PAYPAL_ENV || "sandbox";

const PAYPAL_API =
    PAYPAL_ENV === "live"
        ? "https://api-m.paypal.com"
        : "https://api-m.sandbox.paypal.com";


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

        const clientId = process.env.PAYPAL_CLIENT_ID;
        const clientSecret = process.env.PAYPAL_CLIENT_SECRET;

        if (!clientId || !clientSecret) {
            throw new Error("PayPal credentials are missing");
        }

        const { orderID } = JSON.parse(event.body || "{}");

        if (
            typeof orderID !== "string" ||
            !/^[A-Z0-9]+$/.test(orderID)
        ) {
            return response(400, {
                success: false,
                error: "Invalid PayPal order ID"
            });
        }

        // GET PAYPAL ACCESS TOKEN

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

        // CAPTURE PAYMENT

        const captureResponse = await fetch(
            `${PAYPAL_API}/v2/checkout/orders/${encodeURIComponent(orderID)}/capture`,
            {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${tokenData.access_token}`,
                    "Content-Type": "application/json"
                }
            }
        );

        const captureData = await captureResponse.json();

        if (!captureResponse.ok) {
            console.error("Capture error:", captureData);

            throw new Error(
                captureData.message || "Payment capture failed"
            );
        }

        if (captureData.status !== "COMPLETED") {
            return response(400, {
                success: false,
                error: "Payment has not been completed"
            });
        }

        // CONFIRM SUCCESSFUL PAYMENT

        return response(200, {
            success: true,
            status: captureData.status,
            orderID: captureData.id,
            message: "Payment successfully completed"
        });

    } catch (error) {

        console.error("Payment capture error:", error);

        return response(500, {
            success: false,
            error: error.message || "Payment verification failed"
        });

    }

};