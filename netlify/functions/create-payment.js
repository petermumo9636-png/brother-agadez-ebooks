const { createClient } = require("@supabase/supabase-js");

const BOOKS = {
"better-man": "From a Man to a Better Man",
"attraction-formula": "Attraction Formula",
"limitless": "Limitless",
"power-within": "The Power Is Within"
};

const PRICES = {
KE: { currency: "KES", amount: "100" },
UG: { currency: "UGX", amount: "3342.98" },
BI: { currency: "BIF", amount: "2306.75" },
TZ: { currency: "TZS", amount: "2114.53" },
NG: { currency: "NGN", amount: "1150.75" },
US: { currency: "USD", amount: "10" },
GB: { currency: "GBP", amount: "10.60" },
DE: { currency: "EUR", amount: "10.72" },
FR: { currency: "EUR", amount: "10.72" },
CA: { currency: "CAD", amount: "10.11" },
AU: { currency: "AUD", amount: "10.19" },
IN: { currency: "INR", amount: "90.85" },
OTHER: { currency: "USD", amount: "10" }
};

exports.handler = async function(event) {
if (event.httpMethod !== "POST") {
return {
statusCode: 405,
body: JSON.stringify({ error: "Method not allowed" })
};
}

try {
const { bookId, countryCode } = JSON.parse(event.body || "{}");

if (!BOOKS[bookId]) {
  return {
    statusCode: 400,
    body: JSON.stringify({ error: "Invalid book selected." })
  };
}

const price = PRICES[countryCode] || PRICES.OTHER;

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const orderId = "ebook_" + crypto.randomUUID();

const { error: dbError } = await supabase
  .from("ebook_purchases")
  .insert({
    order_id: orderId,
    book_id: bookId,
    currency: price.currency,
    amount: Number(price.amount),
    payment_status: "pending"
  });

if (dbError) throw dbError;

const response = await fetch(
  "https://clearqo.com/wp-json/clearqo/v1/invoices",
  {
    method: "POST",
    headers: {
      "X-Api-Key": process.env.CLEARQO_API_KEY,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      amount: price.amount,
      currency: price.currency,
      order_id: orderId,
      description: BOOKS[bookId],
      success_url: "https://" + event.headers.host + "/payment-success.html",
      cancel_url: "https://" + event.headers.host + "/payment-cancelled.html"
    })
  }
);

const invoice = await response.json();

if (!response.ok || !invoice.checkout_url) {
  throw new Error(
    invoice.message || invoice.code || "ClearQo invoice creation failed."
  );
}

const { error: updateError } = await supabase
  .from("ebook_purchases")
  .update({
    clearqo_invoice_id: invoice.id
  })
  .eq("order_id", orderId);

if (updateError) throw updateError;

return {
  statusCode: 200,
  headers: {
    "Content-Type": "application/json"
  },
  body: JSON.stringify({
    success: true,
    approvalUrl: invoice.checkout_url
  })
};

} catch (error) {
console.error("Payment creation error:", error);

return {
  statusCode: 500,
  body: JSON.stringify({
    success: false,
    error: "Unable to create payment. Please try again."
  })
};

}
};
