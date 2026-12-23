import { escapeHtml } from "@/lib/html";

type ReceiptData = {
  orderNumber: number;
  tableName: string;
  items: { name: string; quantity: number; unitPrice: number; notes?: string }[];
  total: number;
  paymentMethod: string;
  amountPaid?: number;
  change?: number;
  storeName?: string;
  storeDocument?: string;
};

const paymentLabels: Record<string, string> = {
  dinheiro: "Dinheiro",
  pix: "Pix",
  credito: "Cartão Crédito",
  debito: "Cartão Débito",
};

function formatDocument(v: string) {
  const d = v.replace(/\D/g, "");
  if (d.length === 11) return d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
  return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") || d;
}

function openPrintWindow(html: string) {
  const printWindow = window.open("", "_blank", "width=350,height=600");
  if (printWindow) {
    printWindow.document.write(html);
    printWindow.document.close();
  }
}

function baseStyles() {
  return `
    @media print {
      @page { margin: 4mm; size: 80mm auto; }
      body { margin: 0; }
    }
    body {
      font-family: 'Courier New', monospace;
      font-size: 12px;
      color: #000;
      width: 72mm;
      margin: 0 auto;
      padding: 4mm;
    }
    .center { text-align: center; }
    .bold { font-weight: bold; }
    .divider { border-top: 1px dashed #000; margin: 6px 0; }
    .dotted { border-top: 1px dotted #999; margin: 4px 0; }
    table { width: 100%; border-collapse: collapse; }
    td { padding: 2px 0; vertical-align: top; }
    .total-row td { font-weight: bold; font-size: 14px; padding-top: 6px; }
    .footer { margin-top: 10px; font-size: 10px; text-align: center; color: #666; }
  `;
}

export function printReceipt(data: ReceiptData) {
  const now = new Date();
  const dateStr = now.toLocaleDateString("pt-BR");
  const timeStr = now.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const storeName = data.storeName || "BeachServe";
  const documentLabel = data.storeDocument?.replace(/\D/g, "").length === 11 ? "CPF" : "CNPJ";

  let itemsHtml = "";
  data.items.forEach((item) => {
    const subtotal = item.unitPrice * item.quantity;
    itemsHtml += `
      <tr>
        <td style="text-align:left;">${Number(item.quantity)}x ${escapeHtml(item.name)}</td>
        <td style="text-align:right;">R$ ${subtotal.toFixed(2)}</td>
      </tr>`;
  });

  const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Cupom #${escapeHtml(data.orderNumber)}</title>
  <style>${baseStyles()}</style>
</head>
<body>
  <div class="center bold" style="font-size:16px;margin-bottom:2px;">${escapeHtml(storeName)}</div>
  ${data.storeDocument ? `<div class="center" style="font-size:10px;margin-bottom:2px;">${documentLabel}: ${escapeHtml(formatDocument(data.storeDocument))}</div>` : ""}
  <div class="center" style="font-size:10px;margin-bottom:8px;">Cupom não fiscal</div>
  <div class="divider"></div>

  <div style="display:flex;justify-content:space-between;">
    <span><strong>Pedido:</strong> #${escapeHtml(data.orderNumber)}</span>
    <span>${dateStr} ${timeStr}</span>
  </div>
  <div><strong>Mesa:</strong> ${escapeHtml(data.tableName)}</div>
  <div class="divider"></div>

  <table>
    <thead>
      <tr>
        <td style="text-align:left;" class="bold">Item</td>
        <td style="text-align:right;" class="bold">Valor</td>
      </tr>
    </thead>
    <tbody>${itemsHtml}</tbody>
  </table>

  <div class="divider"></div>
  <table>
    <tr class="total-row">
      <td>TOTAL</td>
      <td style="text-align:right;">R$ ${data.total.toFixed(2)}</td>
    </tr>
  </table>
  <div class="dotted"></div>

  <div><strong>Pagamento:</strong> ${escapeHtml(paymentLabels[data.paymentMethod] || data.paymentMethod)}</div>
  ${data.amountPaid != null && data.paymentMethod === "dinheiro" ? `
    <div>Recebido: R$ ${data.amountPaid.toFixed(2)}</div>
    <div class="bold">Troco: R$ ${(data.change || 0).toFixed(2)}</div>
  ` : ""}

  <div class="footer">
    <div class="divider"></div>
    <p>Obrigado pela preferência! 🌴</p>
    <p>${escapeHtml(storeName)}</p>
  </div>

  <script>window.onload = () => { window.print(); window.onafterprint = () => window.close(); }</script>
</body>
</html>`;

  openPrintWindow(html);
}

export function printKitchenOrder(data: Pick<ReceiptData, "orderNumber" | "tableName" | "items">) {
  const now = new Date();
  const dateStr = now.toLocaleDateString("pt-BR");
  const timeStr = now.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

  let itemsHtml = "";
  data.items.forEach((item) => {
    itemsHtml += `
      <tr>
        <td style="text-align:left;font-size:14px;padding:4px 0;">
          <strong>${Number(item.quantity)}x</strong> ${escapeHtml(item.name)}
          ${item.notes ? `<div style="font-size:12px;color:#555;margin-top:2px;padding-left:20px;">⚠ ${escapeHtml(item.notes)}</div>` : ""}
        </td>
      </tr>`;
  });

  const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Comanda #${escapeHtml(data.orderNumber)}</title>
  <style>
    ${baseStyles()}
    .kitchen-header {
      text-align: center;
      font-size: 18px;
      font-weight: bold;
      padding: 6px 0;
      border: 2px solid #000;
      margin-bottom: 8px;
    }
    .kitchen-meta {
      font-size: 14px;
      font-weight: bold;
    }
  </style>
</head>
<body>
  <div class="kitchen-header">🍳 COZINHA</div>

  <div style="display:flex;justify-content:space-between;" class="kitchen-meta">
    <span>Pedido #${escapeHtml(data.orderNumber)}</span>
    <span>${timeStr}</span>
  </div>
  <div class="kitchen-meta" style="margin-bottom:4px;">Mesa: ${escapeHtml(data.tableName)}</div>
  <div style="font-size:10px;color:#666;">${dateStr}</div>
  <div class="divider"></div>

  <table>
    <tbody>${itemsHtml}</tbody>
  </table>

  <div class="divider"></div>
  <div class="center bold" style="font-size:12px;margin-top:6px;">
    Total de itens: ${data.items.reduce((s, i) => s + i.quantity, 0)}
  </div>

  <script>window.onload = () => { window.print(); window.onafterprint = () => window.close(); }</script>
</body>
</html>`;

  openPrintWindow(html);
}
