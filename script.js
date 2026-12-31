// ===================================
// BROTHER AGADEZ EBOOKS
// COUNTRY, PRICING AND CLEARQO SYSTEM
// ===================================

// Country names and currency information.
// Actual prices come from the Worker API.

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
// GET PRICE FROM WORKER
// ===================================

async function getCountryPrice(countryCode) {
  const code =
    countryPrices[countryCode] ? countryCode : "ZZ";

  const response = await fetch(
    `/api/price?country=${encodeURIComponent(code)}`,
    {
      method: "GET",
      cache: "no-store"
    }
  );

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

async function updatePrices(countryCode) {
  const code =
    countryPrices[countryCode] ? countryCode : "OTHER";

  localStorage.setItem("selectedCountry", code);

  document.querySelectorAll(".price").forEach(price => {
    price.textContent = "Loading price...";
  });

  currencyMessage.textContent =
    "Checking your country's price...";

  try {
    const price = await getCountryPrice(
      code === "OTHER" ? "ZZ" : code
    );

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

    currencyMessage.textContent =
      code === "OTHER"
        ? "Other Countries: " + usdFormatted
        : "Your selected country: " +
          countryPrices[code][0] +
          " | " +
          localFormatted +
          " (approximately " +
          usdFormatted +
          ")";

  } catch (error) {
    console.error("PRICE DISPLAY ERROR:", error);

    document.querySelectorAll(".price").forEach(element => {
      element.textContent = "Price temporarily unavailable";
    });

    currencyMessage.textContent =
      "Unable to retrieve price. Please try again.";
  }
}

// ===================================
// POPULATE COUNTRY DROPDOWN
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
    const response = await fetch(
      "https://ipapi.co/json/"
    );

    if (!response.ok) {
      throw new Error("Country detection failed.");
    }

    const data = await response.json();

    return data.country_code || null;

  } catch (error) {
    console.error(error);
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
  if (this.value) {
    updatePrices(this.value);
  }
});

// ===================================
// CLEARQO CHECKOUT
// ===================================

async function buyBook(bookId, button) {
  const selectedCountry =
    localStorage.getItem("selectedCountry") || "OTHER";

  const countryCode =
    selectedCountry === "OTHER"
      ? "ZZ"
      : selectedCountry;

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

    // Check that the returned amount is valid.
    if (
      typeof data.amount !== "number" ||
      data.amount < 1
    ) {
      throw new Error("Invalid payment amount.");
    }

    window.location.href = data.approvalUrl;

  } catch (error) {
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

    await updatePrices(savedCountry);

    return;
  }

  const detectedCountry = await detectCountry();

  if (
    detectedCountry &&
    countryPrices[detectedCountry]
  ) {
    countrySelect.value = detectedCountry;

    await updatePrices(detectedCountry);

  } else {
    countrySelect.value = "OTHER";

    await updatePrices("OTHER");

    currencyMessage.textContent =
      "Please select your country manually.";

    selectBox.style.display = "block";
  }
}

initializeStore();
