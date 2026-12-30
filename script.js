// ===================================
// BROTHER AGADEZ EBOOKS
// COUNTRY, PRICING AND CLEARQO SYSTEM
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
GB: ["United Kingdom", "USD", 10],
DE: ["Germany", "USD", 10],
FR: ["France", "USD", 10],
IT: ["Italy", "USD", 10],
ES: ["Spain", "USD", 10],
SG: ["Singapore", "USD", 10],
CA: ["Canada", "USD", 10],
AU: ["Australia", "USD", 10],
CN: ["China", "USD", 10],
JP: ["Japan", "USD", 10],
LA: ["Laos", "USD", 10],
UZ: ["Uzbekistan", "USD", 10],
KH: ["Cambodia", "USD", 10],
KR: ["South Korea", "USD", 10],
KZ: ["Kazakhstan", "USD", 10],
LK: ["Sri Lanka", "USD", 10],
IN: ["India", "USD", 10],
KG: ["Kyrgyzstan", "USD", 10],
TR: ["Turkey", "USD", 10],
UA: ["Ukraine", "USD", 10],
UY: ["Uruguay", "USD", 10],
TW: ["Taiwan", "USD", 10],
MX: ["Mexico", "USD", 10],
BO: ["Bolivia", "USD", 10],
TT: ["Trinidad and Tobago", "USD", 10],
BR: ["Brazil", "USD", 10],
BA: ["Bosnia and Herzegovina", "USD", 10],
BG: ["Bulgaria", "USD", 10],
AZ: ["Azerbaijan", "USD", 10],
BN: ["Brunei", "USD", 10],
BH: ["Bahrain", "USD", 10],
KW: ["Kuwait", "USD", 10]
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

function formatPrice(amount, currency) {
try {
return new Intl.NumberFormat("en", {
style: "currency",
currency
}).format(amount);
} catch {
return currency + " " + amount;
}
}

function updatePrices(countryCode) {
const country = countryPrices[countryCode] ||
["Other Countries", "USD", 10];

const formattedPrice = formatPrice(country[2], country[1]);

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

function populateCountries() {
countrySelect.innerHTML =
'<option value="">Select your country</option>';

Object.keys(countryPrices)
    .sort((a, b) =>
        countryPrices[a][0].localeCompare(countryPrices[b][0])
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

async function detectCountry() {
try {
const response = await fetch("https://ipapi.co/json/");
if (!response.ok) throw new Error("Detection failed");

    const data = await response.json();
    return data.country_code || null;
} catch {
    return null;
}

}

// ===================================
// COUNTRY SELECTION
// ===================================

manualButton.addEventListener("click", () => {
selectBox.style.display = "block";
});

countrySelect.addEventListener("change", function() {
if (this.value) updatePrices(this.value);
});

// ===================================
// CLEARQO CHECKOUT
// ===================================

async function buyBook(bookId, button) {
const countryCode =
localStorage.getItem("selectedCountry") || "OTHER";

if (!books[bookId]) {
    alert("Invalid book selected.");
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
                countryCode,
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
updatePrices("OTHER");

const savedCountry =
    localStorage.getItem("selectedCountry");

if (
    savedCountry &&
    (countryPrices[savedCountry] || savedCountry === "OTHER")
) {
    countrySelect.value = savedCountry;
    updatePrices(savedCountry);
    return;
}

const detectedCountry = await detectCountry();

if (detectedCountry && countryPrices[detectedCountry]) {
    countrySelect.value = detectedCountry;
    updatePrices(detectedCountry);
} else {
    updatePrices("OTHER");
    currencyMessage.textContent =
        "Please select your country manually.";
    selectBox.style.display = "block";
}

}

initializeStore();
