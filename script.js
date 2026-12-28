// ===================================
// BROTHER AGADEZ EBOOKS
// COUNTRY, PRICING AND PAYPAL SYSTEM
// ===================================

const countryPrices = {
KE: ["Kenya", "KES", 100],
UG: ["Uganda", "UGX", 3342.98],
BI: ["Burundi", "BIF", 2306.75],
TZ: ["Tanzania", "TZS", 2114.53],
NG: ["Nigeria", "NGN", 1150.75],
KM: ["Comoros", "KMF", 354.27],
LS: ["Lesotho", "LSL", 13.61],

US: ["United States", "USD", 10],
GB: ["United Kingdom", "GBP", 10.60],
DE: ["Germany", "EUR", 10.72],
FR: ["France", "EUR", 10.72],
IT: ["Italy", "EUR", 10.72],
ES: ["Spain", "EUR", 10.72],

SG: ["Singapore", "SGD", 10],
CA: ["Canada", "CAD", 10.11],
AU: ["Australia", "AUD", 10.19],
CN: ["China", "CNY", 18.15],
JP: ["Japan", "JPY", 200.73],

LA: ["Laos", "LAK", 17409.68],
UZ: ["Uzbekistan", "UZS", 9386.91],
KH: ["Cambodia", "KHR", 3124.39],
KR: ["South Korea", "KRW", 1035.35],
KZ: ["Kazakhstan", "KZT", 358.84],
LK: ["Sri Lanka", "LKR", 256.29],
IN: ["India", "INR", 90.85],
KG: ["Kyrgyzstan", "KGS", 67.24],
TR: ["Turkey", "TRY", 39.34],
UA: ["Ukraine", "UAH", 34.86],
UY: ["Uruguay", "UYU", 32.03],
TW: ["Taiwan", "TWD", 25.37],
MX: ["Mexico", "MXN", 15.24],
BO: ["Bolivia", "BOB", 10.13],
TT: ["Trinidad and Tobago", "TTD", 5.22],
BR: ["Brazil", "BRL", 9.39],
BA: ["Bosnia and Herzegovina", "BAM", 8.10],
BG: ["Bulgaria", "BGN", 5.00],
AZ: ["Azerbaijan", "AZN", 5.30],
BN: ["Brunei", "BND", 9.00],
BH: ["Bahrain", "BHD", 10],
KW: ["Kuwait", "KWD", 10]

};

// ===================================
// BOOKS
// ===================================

const books = {
"better-man": "From a Man to a Better Man",
"attraction-formula": "Attraction Formula",
"limitless": "Limitless",
"power-within": "The Power Is Within"
};

// ===================================
// HTML ELEMENTS
// ===================================

const countrySelect =
document.getElementById("countrySelect");

const manualButton =
document.getElementById("manualCountryBtn");

const selectBox =
document.getElementById("countrySelectBox");

const currencyMessage =
document.getElementById("currencyMessage");

// ===================================
// FORMAT PRICE
// ===================================

function formatPrice(amount, currency) {
try {
return new Intl.NumberFormat("en", {
style: "currency",
currency: currency
}).format(amount);
} catch (error) {
return currency + " " + amount;
}
}

// ===================================
// UPDATE PRICES
// ===================================

function updatePrices(countryCode) {
const country =
countryPrices[countryCode] ||
["Other Countries", "USD", 10];

const formattedPrice =
    formatPrice(country[2], country[1]);

document.querySelectorAll(".price").forEach(price => {
    price.textContent = formattedPrice;
});

currencyMessage.textContent =
    "Your selected country: " + country[0];

localStorage.setItem(
    "selectedCountry",
    countryPrices[countryCode] ? countryCode : "OTHER"
);

}

// ===================================
// POPULATE COUNTRIES
// ===================================

function populateCountries() {
countrySelect.innerHTML =
'<option value="">Select your country</option>';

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
other.textContent = "Other Countries - USD 10";

countrySelect.appendChild(other);

}

// ===================================
// AUTOMATIC COUNTRY DETECTION
// ===================================

async function detectCountry() {
try {
const controller = new AbortController();

    const timeout = setTimeout(() => {
        controller.abort();
    }, 4000);

    const response = await fetch(
        "https://ipapi.co/json/",
        { signal: controller.signal }
    );

    clearTimeout(timeout);

    if (!response.ok) {
        throw new Error("Country detection failed");
    }

    const data = await response.json();

    return data.country_code || null;

} catch (error) {
    return null;
}

}

// ===================================
// MANUAL COUNTRY SELECTION
// ===================================

manualButton.addEventListener("click", () => {
selectBox.style.display = "block";
});

countrySelect.addEventListener("change", function() {
if (!this.value) return;

updatePrices(this.value);

});

// ===================================
// PAYPAL CHECKOUT
// ===================================

async function buyBook(bookId, button) {

const countryCode =
    localStorage.getItem("selectedCountry") || "OTHER";

if (!books[bookId]) {
    alert("Invalid book selected.");
    return;
}

if (countryCode === "OTHER" && countrySelect.value) {
    alert("Please confirm your country selection.");
    return;
}

const originalText = button.textContent;

button.disabled = true;
button.textContent = "Connecting to PayPal...";

try {

    const response = await fetch(
        "/.netlify/functions/create-payment",
        {
            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify({
                countryCode: countryCode,
                bookId: bookId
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
        throw new Error("PayPal checkout link is missing.");
    }

    window.location.href = data.approvalUrl;

} catch (error) {

    alert(error.message);

    button.disabled = false;
    button.textContent = originalText;

}

}

// ===================================
// CONNECT BUY BUTTONS
// ===================================

document.querySelectorAll(".buy-button").forEach(button => {

button.addEventListener("click", function() {

    const bookId = this.dataset.book;

    buyBook(bookId, this);

});

});

// ===================================
// INITIALIZE STORE
// ===================================

async function initializeStore() {

populateCountries();

updatePrices("OTHER");

const savedCountry =
    localStorage.getItem("selectedCountry");

if (
    savedCountry &&
    (
        countryPrices[savedCountry] ||
        savedCountry === "OTHER"
    )
) {

    countrySelect.value = savedCountry;

    updatePrices(savedCountry);

    return;
}

const detectedCountry = await detectCountry();

if (
    detectedCountry &&
    countryPrices[detectedCountry]
) {

    countrySelect.value = detectedCountry;

    updatePrices(detectedCountry);

} else {

    updatePrices("OTHER");

    currencyMessage.textContent =
        "Country detection failed. Please select your country.";

    selectBox.style.display = "block";
}

}

// START STORE

initializeStore();