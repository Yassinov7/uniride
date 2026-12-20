// Public receiving details from the supplied Sham Cash image.
export const paymentDetails = Object.freeze({
    identifier: '72e92ed691843975d45bcca3ca22f7f0',
    supervisor: 'م. محمد ياسر فرحان',
    accountName: 'محمد ياسر فرحان',
    phone: '+963984872471',
    qr: '/shamcashQR.jpeg',
    portrait: '/admin%20identity%20pictures.jpeg',
});
export const paymentReceiptUrl = `https://wa.me/${paymentDetails.phone.replace('+', '')}?text=${encodeURIComponent('مرحباً، أود إرسال صورة إشعار الدفع عبر شام كاش لتأكيد العملية وإضافتها إلى محفظتي في UniRide. سأرفق الصورة واسمي المسجّل في التطبيق والمبلغ المحوّل.')}`;
