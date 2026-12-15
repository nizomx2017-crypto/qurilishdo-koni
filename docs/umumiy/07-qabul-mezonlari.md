# Qabul mezonlari

Bu hujjat MVP tayyor deb hisoblanishi uchun minimal natijalarni belgilaydi.

- Kategoriya va mahsulotlar ko‘rinadi, mahsulot qidiriladi.
- Mijoz ro‘yxatdan o‘tmasdan savatchani boshqaradi va buyurtma beradi.
- Kirgan mijozning savatchasi ikkinchi qurilmada ham ko‘rinadi; kirishda akkauntsiz savatcha qo‘shiladi (miqdor ikki barobar bo‘lmaydi); chiqishda shu brauzerdagi nusxa tozalanadi; buyurtma berilgan mahsulotlar savatchadan o‘chadi.
- Mijoz xohlasa Telegram orqali kiradi va faqat o‘z buyurtmalarini ko‘radi; begona buyurtma `404`, mijoz tokeni bilan panel API `401`.
- Xodim username + parol bilan panelga kiradi; huquqi bo‘lmagan bo‘lim va tugmalar ko‘rinmaydi, API esa `403` qaytaradi.
- Administrator va Direktor xodimlar, rollar va huquqlarni boshqaradi.
- Xavfsizlik bo‘yicha avtomatik testlar (`npm test`) o‘tadi.
