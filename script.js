// ===================================
// BROTHER AGADEZ EBOOKS
// SECURE COUNTRY, PRICING AND CLEARQO
// ===================================

const countryPrices = {
KE: ["Kenya", "KES"],
UG: ["Uganda", "UGX"],
BI: ["Burundi", "BIF"],
TZ: ["Tanzania", "TZS"],
NG: ["Nigeria", "NGN"],
KM: ["Comoros", "KMF"],
LS: ["Lesotho", "LSL"],

US: ["United States", "USD"],
GB: ["United Kingdom", "GBP"],
DE: ["Germany", "EUR"],
FR: ["France", "EUR"],
IT: ["Italy", "EUR"],
ES: ["Spain", "EUR"],
SG: ["Singapore", "SGD"],
CA: ["Canada", "CAD"],
AU: ["Australia", "AUD"],
CN: ["China", "CNY"],
JP: ["Japan", "JPY"],

LA: ["Laos", "LAK"],
UZ: ["Uzbekistan", "UZS"],
KH: ["Cambodia", "KHR"],
KR: ["South Korea", "KRW"],
KZ: ["Kazakhstan", "KZT"],
LK: ["Sri Lanka", "LKR"],
IN: ["India", "INR"],
KG: ["Kyrgyzstan", "KGS"],
TR: ["Turkey", "TRY"],
UA: ["Ukraine", "UAH"],
UY: ["Uruguay", "UYU"],
TW: ["Taiwan", "TWD"],
MX: ["Mexico", "MXN"],
BO: ["Bolivia", "BOB"],
TT: ["Trinidad and Tobago", "TTD"],
BR: ["Brazil", "BRL"],
BA: ["Bosnia and Herzegovina", "BAM"],
BG: ["Bulgaria", "BGN"],
AZ: ["Azerbaijan", "AZN"],
BN: ["Brunei", "BND"],
BH: ["Bahrain", "BHD"],
KW: ["Kuwait", "KWD"]
};

const books = {
"better-man": "From a Man to a Better Man",
"attraction-formula": "Attraction Formula",
"limitless": "Limitless",
"power-within": "The Power Is Within"
};

const countrySelect = document.getElementById("countrySelect");
const manualButton = document.getElementById("manualCountryBtn");
const selectBox = document.getElementById("countrySelectBox");
const currencyMessage = document.getElementById("currencyMessage");

let verifiedCountry = "OTHER";

// ===================================
// PRICE FORMATTING
// ===================================

function formatPrice(amount, currency) {
try {
return new Intl.NumberFormat("en", {
style: "currency",
currency: currency
}).format(amount);
} catch {
return currency + " " + amount;
}
}

// ===================================
// GET VERIFIED PRICE FROM WORKER
// ===================================

async function getCountryPrice() {
const response = await fetch("/api/price", {
method: "GET",
cache: "no-store"
});

const data = await response.json();

if (!response.ok || !data.success) {
throw new Error(
data.error || "Could not retrieve ebook price."
);
}

return data;
}

// ===================================
// UPDATE DISPLAYED PRICES
// ===================================

async function updatePrices() {
document.querySelectorAll(".price").forEach(element => {
element.textContent = "Loading price...";
});

currencyMessage.textContent =
"Verifying your country's price...";

try {
const price = await getCountryPrice();

const code = price.countryCode || "OTHER";

verifiedCountry =
  countryPrices[code] ? code : "OTHER";

const localFormatted = formatPrice(
  price.localAmount,
  price.localCurrency
);

const usdFormatted = formatPrice(
  price.usdAmount,
  "USD"
);

document.querySelectorAll(".price").forEach(element => {
  element.textContent =
    `${localFormatted} (${usdFormatted})`;
});

const countryName =
  countryPrices[verifiedCountry]
    ? countryPrices[verifiedCountry][0]
    : "Other Countries";

currencyMessage.textContent =
  "Verified location: " +
  countryName +
  " | " +
  localFormatted +
  " (approximately " +
  usdFormatted +
  ")";

localStorage.setItem(
  "verifiedCountry",
  verifiedCountry
);

} catch (error) {
console.error("PRICE DISPLAY ERROR:", error);

document.querySelectorAll(".price").forEach(element => {
  element.textContent = "Price temporarily unavailable";
});

currencyMessage.textContent =
  "Unable to retrieve your country's price. Please refresh and try again.";

}
}

// ===================================
// COUNTRY DISPLAY
// ===================================

function populateCountries() {
if (!countrySelect) return;

countrySelect.innerHTML =
'<option value="">Country verified automatically</option>';

Object.keys(countryPrices)
.sort((a, b) =>
countryPrices[a][0].localeCompare(
countryPrices[b][0]
)
)
.forEach(code => {
const option = document.createElement("option");

  option.value = code;
  option.textContent = countryPrices[code][0];

  countrySelect.appendChild(option);
});

const other = document.createElement("option");

other.value = "OTHER";
other.textContent = "Other Countries";

countrySelect.appendChild(other);

// Country selection cannot change the verified price.
countrySelect.disabled = true;
}

// ===================================
// MANUAL COUNTRY BUTTON
// ===================================

if (manualButton) {
manualButton.addEventListener("click", () => {
currencyMessage.textContent =
"Your country and price are verified automatically for secure checkout.";
});
}

// ===================================
// CLEARQO CHECKOUT
// ===================================

async function buyBook(bookId, button) {
if (!books[bookId]) {
alert("Invalid ebook selected.");
return;
}

const originalText = button.textContent;

button.disabled = true;
button.textContent = "Creating secure payment...";

try {
const response = await fetch(
"/api/create-payment",
{
method: "POST",
headers: {
"Content-Type": "application/json"
},
body: JSON.stringify({
bookId
})
}
);

const data = await response.json();

if (!response.ok || !data.success) {
  throw new Error(
    data.error || "Payment could not be created."
  );
}

if (!data.approvalUrl) {
  throw new Error("Checkout link unavailable.");
}

if (
  typeof data.amount !== "number" ||
  data.amount < 1
) {
  throw new Error("Invalid payment amount.");
}

window.location.href = data.approvalUrl;

} catch (error) {
console.error("CHECKOUT ERROR:", error);

alert(error.message);

button.disabled = false;
button.textContent = originalText;

}
}

// ===================================
// CONNECT BUY NOW BUTTONS
// ===================================

document.querySelectorAll(".buy-button").forEach(button => {
button.addEventListener("click", function() {
let bookId = this.dataset.book;

if (bookId === "attraction") {
  bookId = "attraction-formula";
}

buyBook(bookId, this);

});
});

// ===================================
// INITIALIZE STORE
// ===================================

async function initializeStore() {
populateCountries();

await updatePrices();
}

initializeStore();
