// Valores em centavos e percentuais em centésimos (10000 = 100%).
// A maior sobra recebe o centavo residual: a divisão sempre fecha o total.
export const DEFAULT_ALLOCATION = Object.freeze({ judge: 1000, storeShare: 3000, prize: 6000, gross: 0 });
export function calculateAllocation(input) {
  const { judge, storeShare, prize, gross } = input;
  const shares = [judge, storeShare, prize];
  if (shares.some(n => !Number.isInteger(n) || n < 0 || n > 10000) || shares.reduce((a,b) => a+b,0) !== 10000)
    throw Error('Os percentuais de juiz, loja e premiação devem somar exatamente 100%.');
  if (!Number.isInteger(gross) || gross < 0 || gross > 1000000000)
    throw Error('Arrecadação inválida. Informe um valor entre R$ 0 e R$ 10.000.000.');
  const products = shares.map(n => n * gross);
  const amounts = products.map(n => Math.floor(n / 10000));
  const order = [0,1,2].sort((a,b) => products[b] % 10000 - products[a] % 10000 || a-b);
  for (let i = 0, remaining = gross - amounts.reduce((a,b)=>a+b,0); i < remaining; i++) amounts[order[i]]++;
  return { judge: amounts[0], storeShare: amounts[1], prize: amounts[2] };
}
