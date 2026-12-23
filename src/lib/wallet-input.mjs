export function walletAmount(raw, direction) {
    const text = String(raw).trim();
    if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) return null;
    const value = Number(text);
    if (!Number.isFinite(value) || value <= 0 || value > 1000000000 || !['credit', 'debit'].includes(direction)) return null;
    return direction === 'debit' ? -value : value;
}

export function walletMoney(value) {
    if (value == null) return 'غير متاح';
    const number = Number(value);
    if (!Number.isFinite(number)) return 'غير متاح';
    if (number !== 0 && Math.abs(number) < 1e-20) return String(number);
    return number.toLocaleString('ar-SY-u-nu-latn', { maximumFractionDigits: 20 });
}
