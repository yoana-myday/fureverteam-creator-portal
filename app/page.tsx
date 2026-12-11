"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { createInvoicePdfBlob, getInvoiceFileName } from "@/lib/invoice-pdf";
import { usesSupportedEnglishCharacters } from "@/lib/input-validation";

type FormStep = "country" | "links" | "details" | "preview";

type InvoiceFormData = {
  country: string;
  firstName: string;
  lastName: string;
  creatorEmail: string;
  companyName: string;
  recipientType: "PERSON" | "BUSINESS" | "";
  bankName: string;
  bankCountry: string;
  routingNumber: string;
  bankCode: string;
  transitNumberBsbCode: string;
  swiftCode: string;
  accountNumber: string;
  legalCountry: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  postalCode: string;
};

type LinkCheckStatus = "idle" | "checking" | "valid" | "invalid" | "unavailable";

type LinkCheckItem = {
  status: LinkCheckStatus;
  platform: string;
};

const t0Countries = [
  "United States",
  "United Kingdom",
  "Canada",
  "Australia",
  "Germany",
  "France",
  "Japan",
  "South Korea",
  "Singapore",
  "United Arab Emirates",
];

const allCountries = [
  "Afghanistan",
  "Albania",
  "Algeria",
  "Andorra",
  "Angola",
  "Antigua and Barbuda",
  "Argentina",
  "Armenia",
  "Australia",
  "Austria",
  "Azerbaijan",
  "Bahamas",
  "Bahrain",
  "Bangladesh",
  "Barbados",
  "Belarus",
  "Belgium",
  "Belize",
  "Benin",
  "Bhutan",
  "Bolivia",
  "Bosnia and Herzegovina",
  "Botswana",
  "Brazil",
  "Brunei",
  "Bulgaria",
  "Burkina Faso",
  "Burundi",
  "Cambodia",
  "Cameroon",
  "Canada",
  "Cape Verde",
  "Central African Republic",
  "Chad",
  "Chile",
  "China (Mainland)",
  "Hong Kong SAR, China",
  "Macao SAR, China",
  "Colombia",
  "Comoros",
  "Congo",
  "Costa Rica",
  "Cote d'Ivoire",
  "Croatia",
  "Cuba",
  "Cyprus",
  "Czech Republic",
  "Democratic Republic of the Congo",
  "Denmark",
  "Djibouti",
  "Dominica",
  "Dominican Republic",
  "Ecuador",
  "Egypt",
  "El Salvador",
  "Equatorial Guinea",
  "Eritrea",
  "Estonia",
  "Eswatini",
  "Ethiopia",
  "Fiji",
  "Finland",
  "France",
  "Gabon",
  "Gambia",
  "Georgia",
  "Germany",
  "Ghana",
  "Greece",
  "Grenada",
  "Guatemala",
  "Guinea",
  "Guinea-Bissau",
  "Guyana",
  "Haiti",
  "Honduras",
  "Hungary",
  "Iceland",
  "India",
  "Indonesia",
  "Iran",
  "Iraq",
  "Ireland",
  "Israel",
  "Italy",
  "Jamaica",
  "Japan",
  "Jordan",
  "Kazakhstan",
  "Kenya",
  "Kiribati",
  "Kuwait",
  "Kyrgyzstan",
  "Laos",
  "Latvia",
  "Lebanon",
  "Lesotho",
  "Liberia",
  "Libya",
  "Liechtenstein",
  "Lithuania",
  "Luxembourg",
  "Madagascar",
  "Malawi",
  "Malaysia",
  "Maldives",
  "Mali",
  "Malta",
  "Marshall Islands",
  "Mauritania",
  "Mauritius",
  "Mexico",
  "Micronesia",
  "Moldova",
  "Monaco",
  "Mongolia",
  "Montenegro",
  "Morocco",
  "Mozambique",
  "Myanmar",
  "Namibia",
  "Nauru",
  "Nepal",
  "Netherlands",
  "New Zealand",
  "Nicaragua",
  "Niger",
  "Nigeria",
  "North Korea",
  "North Macedonia",
  "Norway",
  "Oman",
  "Pakistan",
  "Palau",
  "Panama",
  "Papua New Guinea",
  "Paraguay",
  "Peru",
  "Philippines",
  "Poland",
  "Portugal",
  "Qatar",
  "Romania",
  "Russia",
  "Rwanda",
  "Saint Kitts and Nevis",
  "Saint Lucia",
  "Saint Vincent and the Grenadines",
  "Samoa",
  "San Marino",
  "Sao Tome and Principe",
  "Saudi Arabia",
  "Senegal",
  "Serbia",
  "Seychelles",
  "Sierra Leone",
  "Singapore",
  "Slovakia",
  "Slovenia",
  "Solomon Islands",
  "Somalia",
  "South Africa",
  "South Korea",
  "South Sudan",
  "Spain",
  "Sri Lanka",
  "Sudan",
  "Suriname",
  "Sweden",
  "Switzerland",
  "Syria",
  "Taiwan, China",
  "Tajikistan",
  "Tanzania",
  "Thailand",
  "Timor-Leste",
  "Togo",
  "Tonga",
  "Trinidad and Tobago",
  "Tunisia",
  "Turkey",
  "Turkmenistan",
  "Tuvalu",
  "Uganda",
  "Ukraine",
  "United Arab Emirates",
  "United Kingdom",
  "United States",
  "Uruguay",
  "Uzbekistan",
  "Vanuatu",
  "Vatican City",
  "Venezuela",
  "Vietnam",
  "Yemen",
  "Zambia",
  "Zimbabwe",
];

const orderedCountryOptions = [
  ...t0Countries,
  ...allCountries
    .filter((country) => !t0Countries.includes(country))
    .sort((a, b) => a.localeCompare(b)),
];

const countryLookup = new Map(
  orderedCountryOptions.map((country) => [country.toLowerCase(), country]),
);

function normalizeCountryInput(rawValue: string): string {
  const value = rawValue.trim();
  if (!value) {
    return "";
  }

  const exactMatch = countryLookup.get(value.toLowerCase());
  if (exactMatch) {
    return exactMatch;
  }

  const startsWithMatch = orderedCountryOptions.find((country) =>
    country.toLowerCase().startsWith(value.toLowerCase()),
  );
  if (startsWithMatch) {
    return startsWithMatch;
  }

  const includesMatch = orderedCountryOptions.find((country) =>
    country.toLowerCase().includes(value.toLowerCase()),
  );
  return includesMatch ?? "";
}

const linkPlatforms = [
  "YouTube",
  "TikTok",
  "Instagram",
  "X",
  "Facebook",
  "Vimeo",
  "Twitch",
  "Other",
];

const usStateOptions = [
  { code: "AL", name: "Alabama" },
  { code: "AK", name: "Alaska" },
  { code: "AZ", name: "Arizona" },
  { code: "AR", name: "Arkansas" },
  { code: "CA", name: "California" },
  { code: "CO", name: "Colorado" },
  { code: "CT", name: "Connecticut" },
  { code: "DE", name: "Delaware" },
  { code: "FL", name: "Florida" },
  { code: "GA", name: "Georgia" },
  { code: "HI", name: "Hawaii" },
  { code: "ID", name: "Idaho" },
  { code: "IL", name: "Illinois" },
  { code: "IN", name: "Indiana" },
  { code: "IA", name: "Iowa" },
  { code: "KS", name: "Kansas" },
  { code: "KY", name: "Kentucky" },
  { code: "LA", name: "Louisiana" },
  { code: "ME", name: "Maine" },
  { code: "MD", name: "Maryland" },
  { code: "MA", name: "Massachusetts" },
  { code: "MI", name: "Michigan" },
  { code: "MN", name: "Minnesota" },
  { code: "MS", name: "Mississippi" },
  { code: "MO", name: "Missouri" },
  { code: "MT", name: "Montana" },
  { code: "NE", name: "Nebraska" },
  { code: "NV", name: "Nevada" },
  { code: "NH", name: "New Hampshire" },
  { code: "NJ", name: "New Jersey" },
  { code: "NM", name: "New Mexico" },
  { code: "NY", name: "New York" },
  { code: "NC", name: "North Carolina" },
  { code: "ND", name: "North Dakota" },
  { code: "OH", name: "Ohio" },
  { code: "OK", name: "Oklahoma" },
  { code: "OR", name: "Oregon" },
  { code: "PA", name: "Pennsylvania" },
  { code: "RI", name: "Rhode Island" },
  { code: "SC", name: "South Carolina" },
  { code: "SD", name: "South Dakota" },
  { code: "TN", name: "Tennessee" },
  { code: "TX", name: "Texas" },
  { code: "UT", name: "Utah" },
  { code: "VT", name: "Vermont" },
  { code: "VA", name: "Virginia" },
  { code: "WA", name: "Washington" },
  { code: "WV", name: "West Virginia" },
  { code: "WI", name: "Wisconsin" },
  { code: "WY", name: "Wyoming" },
] as const;

const initialFormData: InvoiceFormData = {
  country: "",
  firstName: "",
  lastName: "",
  creatorEmail: "",
  companyName: "",
  recipientType: "",
  bankName: "",
  bankCountry: "United States",
  routingNumber: "",
  bankCode: "",
  transitNumberBsbCode: "",
  swiftCode: "",
  accountNumber: "",
  legalCountry: "United States",
  addressLine1: "",
  addressLine2: "",
  city: "",
  state: "",
  postalCode: "",
};

function labelForKey(key: keyof InvoiceFormData): string {
  const map: Partial<Record<keyof InvoiceFormData, string>> = {
    country: "Country / Territory",
    firstName: "First Name",
    lastName: "Last Name",
    creatorEmail: "Email",
    companyName: "Company / Studio Name",
    recipientType: "Recipient Type",
    bankName: "Bank",
    bankCountry: "Bank Country / Territory",
    routingNumber: "Routing Number",
    bankCode: "Bank Code / Institution Number",
    transitNumberBsbCode: "Transit Number / BSB Code",
    swiftCode: "SWIFT / BIC",
    accountNumber: "Account Number",
    legalCountry: "Country / Territory",
    addressLine1: "Address Line 1",
    addressLine2: "Address Line 2",
    city: "City",
    state: "State",
    postalCode: "Postal / ZIP Code",
  };

  return map[key] ?? key;
}

function capitalizeFirstLetter(value: string): string {
  const firstLetter = value.match(/\p{L}/u);
  if (!firstLetter || firstLetter.index === undefined) {
    return value;
  }

  const index = firstLetter.index;
  return `${value.slice(0, index)}${value[index].toLocaleUpperCase()}${value.slice(index + 1)}`;
}

export default function Home() {
  const [entryMode, setEntryMode] = useState<"select" | "creator">("select");
  const [step, setStep] = useState<FormStep>("country");
  const [formData, setFormData] = useState<InvoiceFormData>(initialFormData);
  const [error, setError] = useState<string>("");
  const [notice, setNotice] = useState<string>("");
  const [isSubmittingInvoice, setIsSubmittingInvoice] = useState<boolean>(false);
  const [hasConfirmedAccurateDetails, setHasConfirmedAccurateDetails] = useState<boolean>(false);
  const [invoiceMeta, setInvoiceMeta] = useState<{ invoiceNumber: string; invoiceDate: string } | null>(
    null,
  );
  const [countryQuery, setCountryQuery] = useState<string>("");
  const [bankCountryQuery, setBankCountryQuery] = useState<string>("United States");
  const [legalCountryQuery, setLegalCountryQuery] = useState<string>("United States");
  const [cooperationCount, setCooperationCount] = useState<number>(1);
  const [videoLinks, setVideoLinks] = useState<string[]>([""]);
  const [videoAmounts, setVideoAmounts] = useState<string[]>([""]);
  const [linkChecks, setLinkChecks] = useState<LinkCheckItem[]>([{ status: "idle", platform: "" }]);
  const fullName = [formData.firstName.trim(), formData.lastName.trim()].filter(Boolean).join(" ");

  const isUnitedStatesBankCountry = formData.bankCountry === "United States";
  const isCanadaBankCountry = formData.bankCountry === "Canada";
  const isAustraliaBankCountry = formData.bankCountry === "Australia";
  const isUnitedStatesAddressCountry = formData.legalCountry === "United States";

  const updateField = (key: keyof InvoiceFormData, value: string) => {
    setHasConfirmedAccurateDetails(false);
    setFormData((previous) => ({ ...previous, [key]: value }));
  };

  const enforceEnglishOnlyInput = (event: FormEvent<HTMLFormElement>) => {
    const target = event.target;
    if (target instanceof HTMLInputElement && target.type !== "number") {
      target.setCustomValidity(
        usesSupportedEnglishCharacters(target.value)
          ? ""
          : "Please use English letters, numbers, and standard punctuation only.",
      );
    }
  };

  const selectRecipientType = (recipientType: "PERSON" | "BUSINESS") => {
    setHasConfirmedAccurateDetails(false);
    setFormData((previous) => ({
      ...previous,
      recipientType,
      companyName: recipientType === "PERSON" ? "" : previous.companyName,
    }));
  };

  const commitCountryField = (field: "country" | "bankCountry" | "legalCountry", inputValue: string) => {
    const normalized = normalizeCountryInput(inputValue);
    updateField(field, normalized);

    if (field === "country") {
      setCountryQuery(normalized || inputValue);
    } else if (field === "bankCountry") {
      setBankCountryQuery(normalized || inputValue);
    } else {
      setLegalCountryQuery(normalized || inputValue);
    }

    return normalized;
  };

  const continueToDetails = () => {
    const normalizedCountry = commitCountryField("country", countryQuery);
    if (!normalizedCountry) {
      setError("Please select your country first.");
      return;
    }

    if (
      !formData.legalCountry ||
      (formData.legalCountry === "United States" && legalCountryQuery === "United States")
    ) {
      updateField("legalCountry", normalizedCountry);
      setLegalCountryQuery(normalizedCountry);
    }
    if (
      !formData.bankCountry ||
      (formData.bankCountry === "United States" && bankCountryQuery === "United States")
    ) {
      updateField("bankCountry", normalizedCountry);
      setBankCountryQuery(normalizedCountry);
    }

    setError("");
    setStep("links");
  };

  const updateCooperationCount = (count: number) => {
    const safeCount = Math.min(10, Math.max(1, count));
    setCooperationCount(safeCount);
    setVideoLinks((previous) => {
      const next = [...previous];
      while (next.length < safeCount) {
        next.push("");
      }
      return next.slice(0, safeCount);
    });
    setVideoAmounts((previous) => {
      const next = [...previous];
      while (next.length < safeCount) {
        next.push("");
      }
      return next.slice(0, safeCount);
    });
    setLinkChecks((previous) => {
      const next = [...previous];
      while (next.length < safeCount) {
        next.push({ status: "idle", platform: "" });
      }
      return next.slice(0, safeCount);
    });
  };

  const updateLinkAt = (index: number, value: string) => {
    setVideoLinks((previous) => previous.map((item, idx) => (idx === index ? value : item)));
    setLinkChecks((previous) =>
      previous.map((item, idx) =>
        idx === index
          ? {
              status: "idle",
              platform: "",
            }
          : item,
      ),
    );
  };

  const updateVideoAmountAt = (index: number, value: string) => {
    setVideoAmounts((previous) => previous.map((item, idx) => (idx === index ? value : item)));
  };

  const verifySingleLink = useCallback(async (index: number) => {
    const url = videoLinks[index]?.trim();
    if (!url) {
      setLinkChecks((previous) =>
        previous.map((item, idx) =>
          idx === index ? { ...item, status: "invalid", platform: "" } : item,
        ),
      );
      return false;
    }

    setLinkChecks((previous) =>
      previous.map((item, idx) =>
        idx === index ? { ...item, status: "checking", platform: item.platform } : item,
      ),
    );

    try {
      const response = await fetch("/api/verify-link", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ url }),
      });
      const result = (await response.json()) as {
        ok?: boolean;
        status?: LinkCheckStatus;
        platform?: string;
      };

      const isValid = Boolean(response.ok && result.ok);
      const status: LinkCheckStatus = isValid
        ? "valid"
        : result.status === "unavailable"
          ? "unavailable"
          : "invalid";
      setLinkChecks((previous) =>
        previous.map((item, idx) =>
          idx === index
            ? {
                status,
                platform: result.platform ?? "",
              }
            : item,
        ),
      );

      return isValid;
    } catch {
      setLinkChecks((previous) =>
        previous.map((item, idx) =>
          idx === index ? { ...item, status: "unavailable", platform: "" } : item,
        ),
      );
      return false;
    }
  }, [videoLinks]);

  useEffect(() => {
    const hasAnyInput = videoLinks.slice(0, cooperationCount).some((link) => link.trim().length > 0);
    if (!hasAnyInput) {
      return;
    }

    const timer = setTimeout(() => {
      videoLinks.slice(0, cooperationCount).forEach((link, idx) => {
        if (link.trim()) {
          void verifySingleLink(idx);
        }
      });
    }, 700);

    return () => {
      clearTimeout(timer);
    };
  }, [videoLinks, cooperationCount, verifySingleLink]);

  const continueToInvoiceDetails = () => {
    const invalidLinkIndex = visibleLinks.findIndex(
      (link) => !usesSupportedEnglishCharacters(link),
    );
    if (invalidLinkIndex >= 0) {
      setError(`Link ${invalidLinkIndex + 1} contains unsupported non-English characters.`);
      return;
    }
    if (!canSubmitLinks) {
      setError("Please wait until all links are verified.");
      return;
    }
    setError("");
    setStep("details");
  };

  const visibleLinks = videoLinks.slice(0, cooperationCount);
  const visibleAmounts = videoAmounts.slice(0, cooperationCount);
  const visibleChecks = linkChecks.slice(0, cooperationCount);
  const allLinksFilled = visibleLinks.every((link) => link.trim().length > 0);
  const allAmountsValid = visibleAmounts.every((amount) => Number(amount) > 0);
  const anyLinkChecking = visibleChecks.some((item) => item?.status === "checking");
  const allLinksVerified =
    visibleChecks.length === cooperationCount &&
    visibleChecks.every((item) => item?.status === "valid");
  const canSubmitLinks =
    allLinksFilled &&
    allAmountsValid &&
    allLinksVerified &&
    !anyLinkChecking;

  const validateBeforePreview = () => {
    const nonEnglishFields = (Object.keys(formData) as Array<keyof InvoiceFormData>).filter(
      (field) =>
        formData[field].length > 0 && !usesSupportedEnglishCharacters(formData[field]),
    );
    if (nonEnglishFields.length > 0) {
      const labels = nonEnglishFields.map(labelForKey).join(", ");
      setError(
        `English characters only. Please correct these fields: ${labels}.`,
      );
      return false;
    }

    const requiredFields: Array<keyof InvoiceFormData> = [
      "firstName",
      "lastName",
      "creatorEmail",
      "recipientType",
      "bankName",
      "bankCountry",
      "accountNumber",
      "legalCountry",
      "addressLine1",
      "city",
      "postalCode",
    ];
    if (isUnitedStatesBankCountry) {
      requiredFields.push("routingNumber");
    } else {
      requiredFields.push("swiftCode");
    }
    if (isCanadaBankCountry) {
      requiredFields.push("bankCode", "transitNumberBsbCode");
    }
    if (isAustraliaBankCountry) {
      requiredFields.push("transitNumberBsbCode");
    }
    if (isUnitedStatesAddressCountry) {
      requiredFields.push("state");
    }
    if (formData.recipientType === "BUSINESS") {
      requiredFields.push("companyName");
    }

    const missing = requiredFields.filter((field) => !formData[field]?.trim());
    if (missing.length > 0) {
      const labels = missing.map(labelForKey).join(", ");
      setError(`Please complete required fields: ${labels}.`);
      return false;
    }

    setError("");
    return true;
  };

  const submitForPreview = (event: FormEvent) => {
    event.preventDefault();
    if (!validateBeforePreview()) {
      return;
    }
    setError("");
    setStep("preview");
  };

  const goToPreviousStep = () => {
    if (step === "links") {
      setStep("country");
      return;
    }
    if (step === "details") {
      setStep("links");
      return;
    }
    if (step === "preview") {
      setStep("details");
    }
  };

  const formatUsd = (rawValue: string): string => {
    const amount = Number(rawValue || 0);
    return Number.isFinite(amount) ? amount.toFixed(2) : "0.00";
  };

  const downloadPdfFromUrl = (blobUrl: string, invoiceNumber: string) => {
    const link = document.createElement("a");
    link.href = blobUrl;
    link.download = getInvoiceFileName(fullName, invoiceNumber);
    link.click();
  };

  const buildPdf = async (meta: { invoiceNumber: string; invoiceDate: string }) => {
    const lineItems = videoLinks
      .slice(0, cooperationCount)
      .map((url, idx) => ({
        url: url.trim(),
        platform: linkChecks[idx]?.platform || "Other",
        amount: Number(formatUsd(videoAmounts[idx] || "0")),
      }))
      .filter((item) => item.url.length > 0 && item.amount > 0);

    const blob = await createInvoicePdfBlob({
      invoiceNumber: meta.invoiceNumber,
      invoiceDate: meta.invoiceDate,
      fullName,
      creatorEmail: formData.creatorEmail,
      bankName: formData.bankName,
      bankCountry: formData.bankCountry,
      routingNumber: formData.routingNumber,
      bankCode: formData.bankCode,
      transitNumberBsbCode: formData.transitNumberBsbCode,
      swiftCode: formData.swiftCode,
      accountNumber: formData.accountNumber,
      legalCountry: formData.legalCountry,
      addressLine1: formData.addressLine1,
      addressLine2: formData.addressLine2,
      city: formData.city,
      state: formData.state,
      postalCode: formData.postalCode,
      videos: lineItems,
    });
    return blob;
  };

  const downloadSubmittedPdf = async (meta = invoiceMeta) => {
    if (!meta) {
      return;
    }

    const blob = await buildPdf(meta);
    const pdfUrl = URL.createObjectURL(blob);
    downloadPdfFromUrl(pdfUrl, meta.invoiceNumber);
    window.setTimeout(() => URL.revokeObjectURL(pdfUrl), 0);
  };

  const submitInvoice = async () => {
    if (invoiceMeta || !hasConfirmedAccurateDetails) {
      return;
    }

    setIsSubmittingInvoice(true);
    setNotice("");
    setError("");

    try {
      const response = await fetch("/api/creator-submission", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...formData,
          fullName,
          videoItems: videoLinks.slice(0, cooperationCount).map((url, idx) => ({
            url,
            platform: linkChecks[idx]?.platform || "Other",
            campaignTag: "",
            amount: Number(videoAmounts[idx] || 0),
            verified: linkChecks[idx]?.status === "valid",
          })),
        }),
      });

      if (!response.ok) {
        throw new Error("Background sync failed.");
      }

      const result = (await response.json()) as {
        submissionId?: string;
        invoiceNumber?: string;
        invoiceDate?: string;
      };
      if (!result.submissionId || !result.invoiceNumber || !result.invoiceDate) {
        throw new Error("Invalid submission confirmation.");
      }

      const submittedMeta = {
        invoiceNumber: result.invoiceNumber,
        invoiceDate: result.invoiceDate,
      };
      setInvoiceMeta(submittedMeta);

      try {
        await downloadSubmittedPdf(submittedMeta);
        setNotice("Invoice submitted successfully. PDF downloaded.");
      } catch {
        setNotice("Invoice submitted successfully. Use the Download PDF button below to try the download again.");
      }
    } catch {
      setError("Invoice submission failed. No PDF was downloaded. Please try again.");
    } finally {
      setIsSubmittingInvoice(false);
    }
  };

  if (entryMode === "select") {
    return (
      <main className="landing-wrapper">
        <section className="landing-card">
          <Image
            src="/fureverteam-logo-transparent.png"
            alt="FureverTeam Logo"
            width={420}
            height={280}
            className="landing-logo"
            priority
          />
          <h1 className="portal-title">FureverTeam Creator Portal</h1>
          <p className="landing-subtitle">Choose your entry point to continue.</p>
          <div className="landing-actions">
            <button type="button" className="landing-btn landing-btn-primary" onClick={() => setEntryMode("creator")}>
              I am creator / agency
            </button>
            <Link href="/admin" className="landing-btn landing-btn-minor">
              I am from fureverteam
            </Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="portal-wrapper">
      <section className="portal-shell">
        <div className="top-entry-row">
          <Link href="/admin" className="landing-btn landing-btn-minor">
            I am from fureverteam
          </Link>
        </div>
        <header className="hero-card">
          <div>
            <h1 className="portal-title">FureverTeam Creator Portal</h1>
            <p className="portal-subtitle">
              Submit invoice details in minutes. Choose your country, fill your form, preview, and
              generate your invoice PDF.
            </p>
          </div>
        </header>

        <section className="content-grid">
          <aside className="info-panel">
            <h2>Quick Guide</h2>
            <ul className="guide-list">
              <li>Select country first</li>
              <li>Fill invoice details</li>
              <li>Review every field</li>
              <li>Generate and download PDF</li>
            </ul>

            <div className="status-card">
              <h3>Current Step</h3>
              <div className="step-indicator">
                <span className={step === "country" ? "active-step" : ""}>1. Country</span>
                <span className={step === "links" ? "active-step" : ""}>2. Links</span>
                <span className={step === "details" ? "active-step" : ""}>3. Details</span>
                <span className={step === "preview" ? "active-step" : ""}>4. Preview</span>
              </div>
            </div>
          </aside>

          <section className="portal-card">
            {step !== "country" && (
              <div className="step-back-row">
                <button type="button" className="secondary-btn" onClick={goToPreviousStep}>
                  ← Back to previous step
                </button>
              </div>
            )}

            {step === "country" && (
              <div className="country-step">
                <label htmlFor="country">Select your country</label>
                <input
                  id="country"
                  list="country-options"
                  value={countryQuery}
                  onChange={(event) => setCountryQuery(event.target.value)}
                  onBlur={(event) => {
                    commitCountryField("country", event.target.value);
                  }}
                  placeholder="Type country name..."
                  autoComplete="off"
                />
                <datalist id="country-options">
                  {orderedCountryOptions.map((countryName) => (
                    <option key={countryName} value={countryName} />
                  ))}
                </datalist>
                <button type="button" onClick={continueToDetails}>
                  Continue
                </button>
              </div>
            )}

            {step === "links" && (
              <div className="invoice-form">
                <label>
                  Collaboration quantity
                  <select
                    value={cooperationCount}
                    onChange={(event) => updateCooperationCount(Number(event.target.value))}
                  >
                    {Array.from({ length: 10 }, (_, idx) => idx + 1).map((count) => (
                      <option key={count} value={count}>
                        {count}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="links-block">
                  {videoLinks.slice(0, cooperationCount).map((link, index) => {
                    const check = linkChecks[index] ?? { status: "idle", platform: "" };
                    const statusText =
                      check.status === "valid"
                        ? "Verified"
                        : check.status === "unavailable"
                          ? "Verification unavailable"
                          : check.status === "invalid"
                            ? "Not verified"
                            : check.status === "checking"
                              ? "Checking..."
                              : "Waiting";

                    return (
                      <div key={index} className="link-item">
                        <label>
                          Link {index + 1}
                          <input
                            value={link}
                            onChange={(event) => updateLinkAt(index, event.target.value)}
                            placeholder="Paste video link"
                            autoComplete="off"
                          />
                        </label>
                        <div className="amount-row">
                          <label>
                            Amount (USD)
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={videoAmounts[index] || ""}
                              onChange={(event) => updateVideoAmountAt(index, event.target.value)}
                              placeholder="0.00"
                            />
                          </label>
                        </div>

                        <div className="link-meta-row">
                          <span className="platform-pill">
                            {check.platform || linkPlatforms[linkPlatforms.length - 1]}
                          </span>
                          <span
                            className={`link-status ${
                              check.status === "valid"
                                ? "status-valid"
                                : check.status === "unavailable"
                                  ? "status-unavailable"
                                  : check.status === "invalid"
                                    ? "status-invalid"
                                    : check.status === "checking"
                                      ? "status-checking"
                                      : ""
                            }`}
                          >
                            {check.status === "valid" ? "✓ " : ""}
                            {statusText}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="actions">
                  <button type="button" className="secondary-btn" onClick={() => setStep("country")}>
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={() => void continueToInvoiceDetails()}
                    disabled={!canSubmitLinks}
                  >
                    Submit
                  </button>
                </div>
              </div>
            )}

            {step === "details" && (
              <form
                className="invoice-form"
                onInput={enforceEnglishOnlyInput}
                onSubmit={submitForPreview}
              >
                <div className="accuracy-warning" role="alert">
                  <strong>Important: Check every payment detail before entering it.</strong>
                  <p>
                    English only: use English letters, numbers, and standard punctuation in every
                    field. Other languages are not accepted.
                  </p>
                  <p>
                    Use the exact legal name, recipient address, and bank information provided by
                    your bank. Incorrect details may delay the payment or cause the bank to reject it.
                  </p>
                </div>

                <div className="row-2">
                  <label>
                    First Name *
                    <input
                      value={formData.firstName}
                      onChange={(event) =>
                        updateField("firstName", capitalizeFirstLetter(event.target.value))
                      }
                      autoCapitalize="words"
                      autoComplete="given-name"
                      required
                    />
                  </label>
                  <label>
                    Last Name *
                    <input
                      value={formData.lastName}
                      onChange={(event) =>
                        updateField("lastName", capitalizeFirstLetter(event.target.value))
                      }
                      autoCapitalize="words"
                      autoComplete="family-name"
                      required
                    />
                  </label>
                </div>

                <label>
                  Email *
                  <input
                    type="email"
                    value={formData.creatorEmail}
                    onChange={(event) => updateField("creatorEmail", event.target.value)}
                    required
                  />
                </label>

                <label>
                  <span className="form-section-title">Select recipient type</span>
                  <div className="choice-grid">
                    <button
                      type="button"
                      className={`choice-card ${formData.recipientType === "PERSON" ? "choice-card-active" : ""}`}
                      onClick={() => selectRecipientType("PERSON")}
                    >
                      Person
                    </button>
                    <button
                      type="button"
                      className={`choice-card ${formData.recipientType === "BUSINESS" ? "choice-card-active" : ""}`}
                      onClick={() => selectRecipientType("BUSINESS")}
                    >
                      Business
                    </button>
                  </div>
                </label>

                <label>
                  Company / Studio Name{formData.recipientType === "BUSINESS" ? " *" : ""}
                  <input
                    value={formData.companyName}
                    onChange={(event) => updateField("companyName", event.target.value)}
                    autoComplete="organization"
                    disabled={formData.recipientType !== "BUSINESS"}
                    required={formData.recipientType === "BUSINESS"}
                    placeholder={
                      formData.recipientType === "PERSON"
                        ? "Not applicable for Person recipients"
                        : "Select Business to enter a company or studio name"
                    }
                  />
                  <span className="field-note">
                    {formData.recipientType === "BUSINESS"
                      ? "Required for Business recipients."
                      : formData.recipientType === "PERSON"
                        ? "Company details are not collected for Person recipients."
                        : "Choose the recipient type first."}
                  </span>
                </label>

                <h3 className="form-section-title">Bank details</h3>

                <label>
                  Bank *
                  <input
                    value={formData.bankName}
                    onChange={(event) => updateField("bankName", event.target.value)}
                    placeholder="Bank Name"
                    required
                  />
                </label>

                <label>
                  Bank Country or Territory *
                  <input
                    list="country-options"
                    value={bankCountryQuery}
                    onChange={(event) => {
                      const value = event.target.value;
                      setBankCountryQuery(value);
                      updateField("bankCountry", normalizeCountryInput(value));
                    }}
                    onBlur={(event) => {
                      commitCountryField("bankCountry", event.target.value);
                    }}
                    placeholder="Type country name..."
                    autoComplete="off"
                    required
                  />
                </label>

                {isUnitedStatesBankCountry ? (
                  <>
                    <label>
                      Routing number *
                      <input
                        value={formData.routingNumber}
                        onChange={(event) => updateField("routingNumber", event.target.value)}
                        placeholder="Routing Number"
                        required
                      />
                    </label>
                    <p className="helper-text">
                      This information is required to send electronic payments in the U.S.
                    </p>
                  </>
                ) : (
                  <>
                    <label>
                      SWIFT / BIC *
                      <input
                        value={formData.swiftCode}
                        onChange={(event) => updateField("swiftCode", event.target.value)}
                        placeholder="SWIFT / BIC"
                        required
                      />
                    </label>
                    <p className="helper-text">
                      Use the international transfer code for your local receiving bank.
                    </p>
                  </>
                )}

                {isCanadaBankCountry && (
                  <>
                    <label>
                      Bank code / institution number *
                      <input
                        value={formData.bankCode}
                        onChange={(event) => updateField("bankCode", event.target.value)}
                        placeholder="3-digit institution number"
                        required
                      />
                    </label>
                    <label>
                      Transit number *
                      <input
                        value={formData.transitNumberBsbCode}
                        onChange={(event) =>
                          updateField("transitNumberBsbCode", event.target.value)
                        }
                        placeholder="5-digit transit number"
                        required
                      />
                    </label>
                    <p className="helper-text">
                      Both fields are required for Canadian bank payments.
                    </p>
                  </>
                )}

                {isAustraliaBankCountry && (
                  <>
                    <label>
                      BSB code *
                      <input
                        value={formData.transitNumberBsbCode}
                        onChange={(event) =>
                          updateField("transitNumberBsbCode", event.target.value)
                        }
                        placeholder="6-digit BSB code"
                        required
                      />
                    </label>
                    <p className="helper-text">
                      This field is required for Australian bank payments.
                    </p>
                  </>
                )}

                <label>
                  {isUnitedStatesBankCountry ? "Account number *" : "Account number / IBAN *"}
                  <input
                    value={formData.accountNumber}
                    onChange={(event) => updateField("accountNumber", event.target.value)}
                    placeholder={isUnitedStatesBankCountry ? "Account Number" : "Account Number / IBAN"}
                    required
                  />
                </label>
                <p className="helper-text">
                  {isUnitedStatesBankCountry
                    ? "This information is required to send domestic ACH payments."
                    : "Use your local account identifier for international receiving transfers."}
                </p>

                <h3 className="form-section-title">Recipient address (required)</h3>

                <label>
                  Country or Territory *
                  <input
                    list="country-options"
                    value={legalCountryQuery}
                    onChange={(event) => {
                      const value = event.target.value;
                      setLegalCountryQuery(value);
                      updateField("legalCountry", normalizeCountryInput(value));
                    }}
                    onBlur={(event) => {
                      commitCountryField("legalCountry", event.target.value);
                    }}
                    placeholder="Type country name..."
                    autoComplete="off"
                    required
                  />
                </label>
                <p className="helper-text">
                  Entering your address will allow us to send you electronic payments.
                </p>

                <label>
                  Address Line 1 *
                  <input
                    value={formData.addressLine1}
                    onChange={(event) => updateField("addressLine1", event.target.value)}
                    placeholder="Recipient's Address Line 1"
                    required
                  />
                </label>

                <label>
                  Address Line 2
                  <input
                    value={formData.addressLine2}
                    onChange={(event) => updateField("addressLine2", event.target.value)}
                    placeholder="Recipient's Address Line 2"
                  />
                </label>

                <label>
                  City *
                  <input
                    value={formData.city}
                    onChange={(event) => updateField("city", event.target.value)}
                    required
                  />
                </label>

                <div className="row-2">
                  <label>
                    {isUnitedStatesAddressCountry ? "State *" : "State / Province / Region"}
                    {formData.legalCountry === "United States" ? (
                      <select
                        value={formData.state}
                        onChange={(event) => updateField("state", event.target.value)}
                        required
                      >
                        <option value="">Select a state</option>
                        {usStateOptions.map((stateOption) => (
                          <option key={stateOption.code} value={stateOption.name}>
                            {stateOption.name} ({stateOption.code})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        value={formData.state}
                        onChange={(event) => updateField("state", event.target.value)}
                        placeholder="State / Province / Region"
                      />
                    )}
                  </label>
                  <label>
                    Postal / ZIP Code *
                    <input
                      value={formData.postalCode}
                      onChange={(event) => updateField("postalCode", event.target.value)}
                      required
                    />
                  </label>
                </div>

                <div className="actions">
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={() => setStep("links")}
                  >
                    Back
                  </button>
                  <button type="submit">Preview Invoice</button>
                </div>
              </form>
            )}

            {step === "preview" && (
              <div className="preview-box">
                <h2>Invoice Preview</h2>
                <p className="helper-text">
                  Review the information below. The PDF is available only after the invoice is submitted successfully.
                </p>
                <div className="invoice-web-preview">
                  <div className="invoice-preview-header">
                    <div>
                      <p className="invoice-preview-eyebrow">FureverTeam Creator Invoice</p>
                      <h3>{invoiceMeta?.invoiceNumber ?? "Invoice number assigned after submission"}</h3>
                    </div>
                    <span className={invoiceMeta ? "preview-status preview-status-success" : "preview-status"}>
                      {invoiceMeta ? "Submitted" : "Preview only"}
                    </span>
                  </div>

                  <div className="invoice-preview-grid">
                    <section>
                      <h4>Creator</h4>
                      <p>{fullName}</p>
                      <p>{formData.creatorEmail}</p>
                      {formData.companyName && <p>{formData.companyName}</p>}
                    </section>
                    <section>
                      <h4>Payment details</h4>
                      <p>{formData.bankName}</p>
                      <p>{formData.bankCountry}</p>
                      {isUnitedStatesBankCountry && <p>Routing: {formData.routingNumber}</p>}
                      {isCanadaBankCountry && <p>Bank code: {formData.bankCode}</p>}
                      {isCanadaBankCountry && <p>Transit: {formData.transitNumberBsbCode}</p>}
                      {isAustraliaBankCountry && <p>BSB: {formData.transitNumberBsbCode}</p>}
                      {!isUnitedStatesBankCountry && <p>SWIFT / BIC: {formData.swiftCode}</p>}
                      <p>Account: {formData.accountNumber}</p>
                    </section>
                    <section>
                      <h4>Recipient address</h4>
                      <p><strong>Address Line 1:</strong> {formData.addressLine1}</p>
                      {formData.addressLine2 && (
                        <p><strong>Address Line 2:</strong> {formData.addressLine2}</p>
                      )}
                      <p><strong>City:</strong> {formData.city}</p>
                      {formData.state && (
                        <p><strong>State / Province / Region:</strong> {formData.state}</p>
                      )}
                      <p><strong>Postal / ZIP Code:</strong> {formData.postalCode}</p>
                      <p><strong>Country / Territory:</strong> {formData.legalCountry}</p>
                    </section>
                  </div>

                  <div className="invoice-preview-items">
                    <div className="invoice-preview-item invoice-preview-item-heading">
                      <span>Collaboration</span>
                      <span>Amount (USD)</span>
                    </div>
                    {videoLinks.slice(0, cooperationCount).map((url, idx) => (
                      <div className="invoice-preview-item" key={`${url}-${idx}`}>
                        <span>
                          {linkChecks[idx]?.platform || "Other"} · {url}
                        </span>
                        <span>${formatUsd(videoAmounts[idx] || "0")}</span>
                      </div>
                    ))}
                    <div className="invoice-preview-total">
                      <span>Total</span>
                      <strong>
                        ${videoAmounts
                          .slice(0, cooperationCount)
                          .reduce((sum, amount) => sum + Number(amount || 0), 0)
                          .toFixed(2)}
                      </strong>
                    </div>
                  </div>
                </div>

                {!invoiceMeta && (
                  <label className="accuracy-confirmation">
                    <input
                      type="checkbox"
                      checked={hasConfirmedAccurateDetails}
                      onChange={(event) => setHasConfirmedAccurateDetails(event.target.checked)}
                    />
                    <span>
                      I have carefully checked the recipient name, address, bank details, account
                      number, and collaboration amount. I confirm that all information is accurate.
                    </span>
                  </label>
                )}

                <div className="actions">
                  {!invoiceMeta ? (
                    <>
                      <button
                        type="button"
                        className="secondary-btn"
                        onClick={() => {
                          setHasConfirmedAccurateDetails(false);
                          setStep("details");
                        }}
                      >
                        Edit Details
                      </button>
                      <button
                        type="button"
                        onClick={submitInvoice}
                        disabled={isSubmittingInvoice || !hasConfirmedAccurateDetails}
                      >
                        {isSubmittingInvoice ? "Submitting..." : "Submit Invoice & Download PDF"}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void downloadSubmittedPdf()}
                      disabled={isSubmittingInvoice}
                    >
                      Download PDF
                    </button>
                  )}
                </div>
              </div>
            )}

            {error && <p className="error-text">{error}</p>}
            {notice && <p className="notice-text">{notice}</p>}
          </section>
        </section>

        <section className="feature-strip">
          <article>
            <h3>Country Routing</h3>
            <p>Country first, then localized tax/currency defaults.</p>
          </article>
          <article>
            <h3>Invoice Preview</h3>
            <p>Creators can check every field before final PDF generation.</p>
          </article>
          <article>
            <h3>Creator Ready</h3>
            <p>Clean flow, branded portal, and one-click invoice download.</p>
          </article>
        </section>
      </section>
    </main>
  );
}
