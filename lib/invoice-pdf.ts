import { PDFDocument, PDFName, StandardFonts, rgb } from "pdf-lib";

export type InvoicePdfVideo = {
  platform: string;
  amount: number;
};

export type InvoicePdfInput = {
  invoiceNumber: string;
  invoiceDate: string;
  fullName: string;
  creatorEmail: string;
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
  videos: InvoicePdfVideo[];
};

export function getInvoiceFileName(fullName: string, invoiceNumber?: string): string {
  const safeName = (fullName || "creator")
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase() || "creator";
  const safeInvoiceNumber = invoiceNumber?.replace(/[^a-zA-Z0-9-]+/g, "-") || "invoice";
  return `${safeInvoiceNumber}-${safeName}.pdf`;
}

export async function createInvoicePdfBlob(input: InvoicePdfInput): Promise<Blob> {
  const lineItems = input.videos.filter(
    (item) => item.platform.trim().length > 0 && Number.isFinite(item.amount) && item.amount > 0,
  );
  const primaryAmount = lineItems[0]?.amount ?? 0;
  const noteAmount = lineItems.slice(1).reduce((sum, item) => sum + item.amount, 0);
  const totalAmount = primaryAmount + noteAmount;

  const platformCountMap = lineItems.reduce<Record<string, number>>((acc, item) => {
    acc[item.platform] = (acc[item.platform] || 0) + 1;
    return acc;
  }, {});
  const detailLines = Object.entries(platformCountMap)
    .map(
      ([platform, count]) =>
        `${count === 1 ? "One" : String(count)} ${platform} Video${count > 1 ? "s" : ""}`,
    )
    .slice(0, 4);

  const isUnitedStatesBank = input.bankCountry === "United States";
  const isCanadaBank = input.bankCountry === "Canada";
  const isAustraliaBank = input.bankCountry === "Australia";
  const paymentBankLines = isUnitedStatesBank
    ? [
        `Bank: ${input.bankName || "-"}`,
        `Routing Number: ${input.routingNumber || "-"}`,
        `Account Number: ${input.accountNumber || "-"}`,
      ]
    : isCanadaBank
      ? [
          `Bank: ${input.bankName || "-"}`,
          `Bank Code: ${input.bankCode || "-"}`,
          `Transit Number: ${input.transitNumberBsbCode || "-"}`,
          `SWIFT / BIC: ${input.swiftCode || "-"}`,
          `Account Number: ${input.accountNumber || "-"}`,
        ]
      : isAustraliaBank
        ? [
            `Bank: ${input.bankName || "-"}`,
            `BSB Code: ${input.transitNumberBsbCode || "-"}`,
            `SWIFT / BIC: ${input.swiftCode || "-"}`,
            `Account Number: ${input.accountNumber || "-"}`,
          ]
        : [
            `Bank: ${input.bankName || "-"}`,
            `SWIFT / BIC: ${input.swiftCode || "-"}`,
            `Account Number / IBAN: ${input.accountNumber || "-"}`,
          ];
  const paymentAddressLines = [
    `Address Line 1: ${input.addressLine1 || "-"}`,
    input.addressLine2 ? `Address Line 2: ${input.addressLine2}` : "",
    `City: ${input.city || "-"}`,
    input.state ? `State / Province / Region: ${input.state}` : "",
    `Postal / ZIP Code: ${input.postalCode || "-"}`,
    `Country / Territory: ${input.legalCountry || "-"}`,
  ].filter((line) => line.trim().length > 0);

  const templateResponse = await fetch("/invoice-editable-template.pdf");
  if (!templateResponse.ok) {
    throw new Error("Failed to load invoice template.");
  }

  const pdfDoc = await PDFDocument.load(await templateResponse.arrayBuffer());
  const form = pdfDoc.getForm();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const setText = (fieldName: string, value: string, fontSize = 10) => {
    try {
      const field = form.getTextField(fieldName);
      field.setText(value);
      field.setFontSize(fontSize);
    } catch {
      // Some historic templates do not contain every optional field.
    }
  };

  setText("date", input.invoiceDate, 10);
  setText("invoice number", input.invoiceNumber, 10);
  setText("creator name", "", 10);
  setText("creator email address", "", 10);
  setText("payment information", "", 10);
  setText("first", "", 10);
  setText("second", "", 10);
  setText("Third", "", 10);
  setText("forth", "", 10);
  setText("video amount", "", 10);
  setText("note amount", "", 10);
  setText("total amount", "", 10);
  setText("note", "", 10);

  try {
    const paymentField = form.getTextField("payment information");
    const fieldWithWidgets = paymentField as unknown as {
      acroField: {
        getWidgets: () => Array<{
          getRectangle: () => { x: number; y: number; width: number; height: number };
        }>;
      };
    };
    const widgets = fieldWithWidgets.acroField.getWidgets();
    if (widgets.length >= 2) {
      const page = pdfDoc.getPages()[0];
      const [rectA, rectB] = widgets.map((widget) => widget.getRectangle());
      const paymentRect = rectA.y > rectB.y ? rectB : rectA;
      const backgroundColor = rgb(250 / 255, 248 / 255, 235 / 255);
      const paymentShift = 12;

      const drawLines = (
        lines: string[],
        rect: { x: number; y: number; width: number; height: number },
        fontSize = 10,
        lineHeight = 11,
      ) => {
        lines.forEach((line, index) => {
          const y = rect.y + rect.height - fontSize - index * lineHeight;
          if (y >= rect.y) {
            page.drawText(line, { x: rect.x, y, size: fontSize, font });
          }
        });
      };

      page.drawRectangle({
        x: 55,
        y: 482,
        width: 270,
        height: 132,
        color: backgroundColor,
      });
      page.drawText(input.fullName || "-", { x: 60.2, y: 599, size: 10, font });
      page.drawText(input.creatorEmail || "-", { x: 60.2, y: 582, size: 10, font });
      page.drawText("Address:", { x: 60.2, y: 556, size: 12, font: boldFont });
      paymentAddressLines.forEach((line, index) => {
        page.drawText(line, { x: 60.2, y: 539 - index * 10.5, size: 9, font });
      });

      page.drawRectangle({
        x: 50,
        y: 394,
        width: 510,
        height: 88,
        color: backgroundColor,
      });
      page.drawText("Payment Information:", {
        x: 59.8,
        y: 458,
        size: 13,
        font: boldFont,
      });
      drawLines(
        paymentBankLines,
        { ...paymentRect, y: paymentRect.y - paymentShift },
        10,
        paymentBankLines.length >= 5 ? 10.5 : 11,
      );
    }
  } catch {
    // The text fields above remain a usable fallback.
  }

  try {
    const page = pdfDoc.getPages()[0];
    const backgroundColor = rgb(250 / 255, 248 / 255, 235 / 255);
    const lineColor = rgb(0.12, 0.12, 0.12);
    const sectionShift = 12;

    page.drawRectangle({
      x: 50,
      y: 112,
      width: 510,
      height: 278,
      color: backgroundColor,
    });

    page.drawLine({
      start: { x: 57.76, y: 373.33 },
      end: { x: 554.24, y: 373.33 },
      thickness: 0.5,
      color: lineColor,
    });

    page.drawText("Collaboration details:", {
      x: 55.7,
      y: 366.7 - sectionShift - 12,
      size: 14,
      font: boldFont,
    });
    page.drawText("DESCRIPTION", {
      x: 55.7,
      y: 337 - sectionShift,
      size: 12,
      font: boldFont,
    });
    page.drawText("AMOUNT (USD)", {
      x: 446.7,
      y: 337 - sectionShift,
      size: 12,
      font: boldFont,
    });
    page.drawText("SOCIAL MEDIA COLLABORATION", {
      x: 55.7,
      y: 316.7 - sectionShift,
      size: 11,
      font: boldFont,
    });

    const detailLineY = [299.2, 281.1, 262.1, 243.4];
    detailLines.forEach((line, index) => {
      page.drawText(line, {
        x: 56,
        y: detailLineY[index] - sectionShift,
        size: 10,
        font,
      });
    });

    if (primaryAmount > 0) {
      page.drawText(primaryAmount.toFixed(2), {
        x: 448.5,
        y: 275.4 - sectionShift,
        size: 10,
        font,
      });
    }
    if (noteAmount > 0) {
      page.drawText(noteAmount.toFixed(2), {
        x: 448.5,
        y: 215.8 - sectionShift,
        size: 10,
        font,
      });
    }

    page.drawText("TOTAL (USD)", {
      x: 349.1,
      y: 187.1 - sectionShift,
      size: 12,
      font: boldFont,
    });
    page.drawText(totalAmount > 0 ? totalAmount.toFixed(2) : "0.00", {
      x: 470.6,
      y: 186.9 - sectionShift,
      size: 10,
      font,
    });

    const drawRule = (x1: number, y1: number, x2: number, y2: number, thickness = 0.5) => {
      page.drawLine({
        start: { x: x1, y: y1 - sectionShift },
        end: { x: x2, y: y2 - sectionShift },
        thickness,
        color: lineColor,
      });
    };
    drawRule(424.36, 356.81, 424.36, 179.26);
    drawRule(55.7, 329.08, 552.08, 329.08);
    drawRule(55.7, 233.83, 552.08, 233.83, 0.8);
    drawRule(55.7, 206.55, 552.08, 206.55);
    drawRule(54.31, 132.76, 549.41, 132.76);
  } catch {
    // Keep the rest of the invoice usable if a historic template differs.
  }

  form.updateFieldAppearances(font);
  form.flatten();
  pdfDoc.getPages().forEach((page) => page.node.delete(PDFName.of("Annots")));
  pdfDoc.catalog.delete(PDFName.of("AcroForm"));

  const bytes = await pdfDoc.save({ useObjectStreams: false });
  const arrayBuffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
  return new Blob([arrayBuffer], { type: "application/pdf" });
}
