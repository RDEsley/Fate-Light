/** Formas de pagamento oferecidas nas baixas e nos lançamentos já pagos. */
export const paymentMethodOptions = [
  "Pix",
  "Boleto",
  "Cartão",
  "Transferência",
  "Dinheiro",
  "Outro",
].map((method) => ({ label: method, value: method }));
