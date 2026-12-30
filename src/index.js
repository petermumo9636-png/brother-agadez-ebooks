export default {
async fetch(request, env) {
const url = new URL(request.url);

// Payment creation endpoint
if (url.pathname === "/api/create-payment") {
  if (request.method !== "POST") {
    return new Response("Method not allowed", {
      status: 405
    });
  }

  return Response.json({
    success: false,
    error: "Payment integration is not configured yet."
  }, {
    status: 503
  });
}

// ClearQo webhook endpoint
if (url.pathname === "/api/clearqo-webhook") {
  if (request.method !== "POST") {
    return new Response("Method not allowed", {
      status: 405
    });
  }

  return Response.json({
    success: false,
    error: "Webhook verification is not configured yet."
  }, {
    status: 503
  });
}

// Serve website files
return env.ASSETS.fetch(request);

}
};
