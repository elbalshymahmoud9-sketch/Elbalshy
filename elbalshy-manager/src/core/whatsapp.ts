// رسائل واتساب جاهزة. المستخدم بيراجعها ويبعتها بنفسه.
export function messages(name: string, returned: boolean, away: boolean) {
  const hello = `أهلًا ${name || 'بحضرتك'}، معاك Elbalshy.`
  return [
    ...(returned ? [{ label: 'متابعة المرتجع',
      text: `${hello} حابين نطمن إن مشكلة الاسترجاع اتحلت، ونعرف رأيك في الخدمة ومدى رضاك.` }] : []),
    ...(away ? [{ label: 'وحشتنا', text: `${hello} بقالنا فترة ما شفناكش، ويسعدنا تشرفنا تاني.` }] : []),
    { label: 'شكر', text: `${hello} شكرًا لزيارتك، ولو عندك أي ملاحظة على الخدمة أو المنتج يهمنا نسمعها.` },
  ]
}

// أرقام مصر 01xxxxxxxxx بتتحول للصيغة الدولية
export function whatsappUrl(phone: string, text: string) {
  const digits = phone.replace(/\D/g, '').replace(/^00/, '')
  return `https://wa.me/${/^01\d{9}$/.test(digits) ? '2' + digits : digits}?text=${encodeURIComponent(text)}`
}
