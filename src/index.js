// ==========================================
// BROTHER AGADEZ EBOOKS
// CLEARQO PAYMENTS + SECURE EBOOK DELIVERY
// ==========================================

const BOOKS = {
    "better-man": {
        title: "From a Man to a Better Man",
        file: "better-man.pdf"
    },
    "attraction-formula": {
        title: "Attraction Formula",
        file: "attraction-formula.pdf"
    },
    "limitless": {
        title: "Limitless",
        file: "limitless.pdf"
    },
    "power-within": {
        title: "The Power Is Within",
        file: "as-within.pdf"
    }
};

const PRICE = 10;
const BUCKET = "ebooks";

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

// ==========================================
// CREATE CLEARQO PAYMENT
// ==========================================

async function createPayment(request, env) {
    try {
        const { bookId } = await request.json();

        if (!BOOKS[bookId]) {
            return json({
                success: false,
                error: "Invalid ebook."
            }, 400);
        }

        const orderId = crypto.randomUUID();

        const purchaseResponse = await fetch(
            `${env.SUPABASE_URL}/rest/v1/ebook_purchases`,
            {
                method: "POST",
                headers: {
                    ...supabaseHeaders(env),
                    Prefer: "return=representation"
                },
                body: JSON.stringify({
                    order_id: orderId,
                    book_id: bookId,
                    currency: "USD",
                    amount: PRICE,
                    payment_status: "pending"
                })
            }
        );

        if (!purchaseResponse.ok) {
            throw new Error("Could not create purchase record.");
        }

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
                    amount: String(PRICE),
                    currency: "USD",
                    order_id: orderId,
                    description: BOOKS[bookId].title,
                    success_url:
                        `${siteUrl}/payment-success.html?order_id=${encodeURIComponent(orderId)}`,
                    cancel_url:
                        `${siteUrl}/payment-cancelled.html`,
                    webhook_url:
                        `${siteUrl}/api/clearqo-webhook`
                })
            }
        );

        const invoice = await invoiceResponse.json();

        if (!invoiceResponse.ok || !invoice.checkout_url || !invoice.id) {
            throw new Error("ClearQo invoice creation failed.");
        }

        const updateResponse = await fetch(
            `${env.SUPABASE_URL}/rest/v1/ebook_purchases?order_id=eq.${encodeURIComponent(orderId)}`,
            {
                method: "PATCH",
                headers: supabaseHeaders(env),
                body: JSON.stringify({
                    clearqo_invoice_id: invoice.id
                })
            }
        );

        if (!updateResponse.ok) {
            throw new Error("Could not save invoice reference.");
        }

        return json({
            success: true,
            approvalUrl: invoice.checkout_url
        });

    } catch (error) {
        console.error("Payment creation error:", error);

        return json({
            success: false,
            error: "Payment creation failed. Please try again."
        }, 500);
    }
}

// ==========================================
// VERIFY CLEARQO WEBHOOK
// ==========================================

async function verifyWebhook(request, env) {
    try {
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
        ).map(byte =>
            byte.toString(16).padStart(2, "0")
        ).join("");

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

        const invoiceResponse = await fetch(
            `https://clearqo.com/wp-json/clearqo/v1/invoices/${encodeURIComponent(invoiceId)}`,
            {
                headers: {
                    "X-Api-Key": env.CLEARQO_API_KEY
                }
            }
        );

        if (!invoiceResponse.ok) {
            throw new Error("Could not verify invoice.");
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

        const updateResponse = await fetch(
            `${env.SUPABASE_URL}/rest/v1/ebook_purchases?order_id=eq.${encodeURIComponent(orderId)}&clearqo_invoice_id=eq.${encodeURIComponent(invoiceId)}&payment_status=eq.pending`,
            {
                method: "PATCH",
                headers: supabaseHeaders(env),
                body: JSON.stringify({
                    payment_status: "paid",
                    txid: invoice.txid || null,
                    paid_at: invoice.paid_at || new Date().toISOString()
                })
            }
        );

        if (!updateResponse.ok) {
            throw new Error("Could not update purchase.");
        }

        return json({ success: true });

    } catch (error) {
        console.error("Webhook error:", error);

        return new Response("Webhook processing failed", {
            status: 500
        });
    }
}

// ==========================================
// SECURE EBOOK DOWNLOAD
// ==========================================

async function downloadEbook(request, env) {
    try {
        const url = new URL(request.url);
        const orderId = url.searchParams.get("order_id");

        if (!orderId) {
            return json({
                success: false,
                error: "Missing order reference."
            }, 400);
        }

        const purchaseResponse = await fetch(
            `${env.SUPABASE_URL}/rest/v1/ebook_purchases?order_id=eq.${encodeURIComponent(orderId)}&select=book_id,payment_status`,
            {
                headers: supabaseHeaders(env)
            }
        );

        if (!purchaseResponse.ok) {
            throw new Error("Could not check purchase.");
        }

        const purchases = await purchaseResponse.json();

        if (!purchases.length) {
            return json({
                success: false,
                error: "Purchase not found."
            }, 404);
        }

        const purchase = purchases[0];

        if (purchase.payment_status !== "paid") {
            return json({
                success: false,
                error: "Payment has not been confirmed yet."
            }, 403);
        }

        const book = BOOKS[purchase.book_id];

        if (!book) {
            throw new Error("Ebook not found.");
        }

        const storageResponse = await fetch(
            `${env.SUPABASE_URL}/storage/v1/object/sign/${BUCKET}/${encodeURIComponent(book.file)}`,
            {
                method: "POST",
                headers: supabaseHeaders(env),
                body: JSON.stringify({
                    expiresIn: 300
                })
            }
        );

        if (!storageResponse.ok) {
            throw new Error("Could not create download link.");
        }

        const signed = await storageResponse.json();

        const downloadUrl = signed.signedURL.startsWith("http")
            ? signed.signedURL
            : `${env.SUPABASE_URL}/storage/v1${signed.signedURL}`;

        return json({
            success: true,
            title: book.title,
            downloadUrl
        });

    } catch (error) {
        console.error("Download error:", error);

        return json({
            success: false,
            error: "Could not prepare your ebook download."
        }, 500);
    }
}

// ==========================================
// MAIN CLOUDFLARE WORKER
// ==========================================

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

        if (url.pathname === "/api/download") {
            if (request.method !== "GET") {
                return new Response("Method not allowed", {
                    status: 405
                });
            }

            return downloadEbook(request, env);
        }

        return env.ASSETS.fetch(request);
    }
};
