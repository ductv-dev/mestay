import {
  availableCredit, installmentTotal, lastBillingDay, leaseBill, paymentHistory, PAYMENT_LABELS, todayIso, type InvoiceLanguage, type LeasePeriod, type PaymentMethod,
  type PaymentOption,
} from '@mestay/shared';

export const languageNames: Record<InvoiceLanguage, string> = {
  vi: 'Tiếng Việt', ru: 'Tiếng Nga', en: 'Tiếng Anh', zh: 'Tiếng Trung (giản thể)', ko: 'Tiếng Hàn',
};

interface Translation {
  title: string;
  guest: string;
  room: string;
  period: string;
  issued: string;
  rent: string;
  meter: string;
  waterMeter: string;
  electricity: string;
  water: string;
  people: string;
  fee: string;
  discount: string;
  total: string;
  paid: string;
  request: string;
  confirmed: string;
  credit: string;
  remaining: string;
  forwarded: string;
  returned: string;
  retained: string;
  waived: string;
  deposit: string;
  depositUsed: string;
  damage: string;
  cleaning: string;
  refund: string;
  refunded: string;
  footer: string;
  bank: string;
  account: string;
  beneficiary: string;
  methods: Record<PaymentMethod, string>;
}

const translations: Record<InvoiceLanguage, Translation> = {
  vi: {
    deposit: 'Tiền cọc', depositUsed: 'Trừ tiền cọc', damage: 'Phụ phí hư hỏng', cleaning: 'Phụ phí vệ sinh',
    refund: 'Hoàn cho khách', refunded: 'Đã hoàn cho khách',
    footer: 'Hóa đơn được tạo bằng ứng dụng MeStay · mestay.io.vn',
    credit: 'Trừ dư kỳ trước', remaining: 'Còn dư', forwarded: 'Chuyển kỳ sau', returned: 'Đã trả lại', retained: 'Chênh lệch', waived: 'Bỏ qua tiền lẻ',
    bank: 'Ngân hàng', account: 'Số tài khoản', beneficiary: 'Người thụ hưởng',
    title: 'Hóa đơn thuê phòng', guest: 'Người thuê', room: 'Phòng', period: 'Kỳ thuê', issued: 'Ngày lập',
    rent: 'Tiền phòng', meter: 'Chỉ số điện', waterMeter: 'Chỉ số nước', electricity: 'Tiền điện', water: 'Tiền nước', people: 'người',
    fee: 'Phí dịch vụ', discount: 'Giảm giá', total: 'Tổng thanh toán', paid: 'Đã thanh toán',
    request: 'Vui lòng kiểm tra và xác nhận các khoản phí trong hóa đơn này.',
    confirmed: 'Bạn đã xác nhận hóa đơn. Vui lòng thanh toán số tiền trên.', methods: PAYMENT_LABELS,
  },
  ru: {
    deposit: 'Залог', depositUsed: 'Зачёт залога', damage: 'Возмещение ущерба', cleaning: 'Дополнительная уборка',
    refund: 'К возврату', refunded: 'Возвращено арендатору',
    footer: 'Счёт создан в приложении MeStay · mestay.io.vn',
    credit: 'Зачёт переплаты', remaining: 'Остаток переплаты', forwarded: 'Перенос на следующий период',
    returned: 'Возвращено', retained: 'Разница', waived: 'Списано при округлении', bank: 'Банк', account: 'Номер счёта', beneficiary: 'Получатель',
    title: 'Счёт за аренду', guest: 'Арендатор', room: 'Номер', period: 'Период аренды', issued: 'Дата счёта',
    rent: 'Арендная плата', meter: 'Показания счётчика', waterMeter: 'Показания счётчика воды', electricity: 'Электроэнергия', water: 'Вода', people: 'чел.',
    fee: 'Обслуживание', discount: 'Скидка', total: 'Итого к оплате', paid: 'Оплачено',
    request: 'Пожалуйста, проверьте и подтвердите начисления по этому счёту.',
    confirmed: 'Вы подтвердили счёт. Пожалуйста, оплатите указанную сумму.',
    methods: { cash: 'Наличные', transfer: 'Банковский перевод', card: 'Карта', wallet: 'Электронный кошелёк', other: 'Другое' },
  },
  en: {
    deposit: 'Deposit', depositUsed: 'Deposit applied', damage: 'Damage charge', cleaning: 'Extra cleaning',
    refund: 'Refund due', refunded: 'Refunded',
    footer: 'Invoice created with the MeStay app · mestay.io.vn',
    credit: 'Previous credit', remaining: 'Remaining credit', forwarded: 'Credit for next period', returned: 'Cash returned',
    retained: 'Overpayment accepted', waived: 'Rounding adjustment', bank: 'Bank', account: 'Account number', beneficiary: 'Beneficiary',
    title: 'Rental invoice', guest: 'Tenant', room: 'Room', period: 'Rental period', issued: 'Issue date',
    rent: 'Rent', meter: 'Meter readings', waterMeter: 'Water meter readings', electricity: 'Electricity', water: 'Water', people: 'people',
    fee: 'Service fee', discount: 'Discount', total: 'Total due', paid: 'Paid',
    request: 'Please review and confirm the charges on this invoice.',
    confirmed: 'You have confirmed this invoice. Please pay the amount shown above.',
    methods: { cash: 'Cash', transfer: 'Bank transfer', card: 'Card', wallet: 'E-wallet', other: 'Other' },
  },
  zh: {
    deposit: '押金', depositUsed: '押金抵扣', damage: '损坏赔偿', cleaning: '额外清洁费',
    refund: '应退金额', refunded: '已退款',
    footer: '本账单由 MeStay 应用生成 · mestay.io.vn',
    credit: '上期余额抵扣', remaining: '剩余余额', forwarded: '结转下期', returned: '已退现金', retained: '已确认差额', waived: '抹零',
    bank: '银行', account: '银行账号', beneficiary: '收款人',
    title: '租房账单', guest: '租客', room: '房号', period: '租赁期间', issued: '开单日期',
    rent: '房租', meter: '电表读数', waterMeter: '水表读数', electricity: '电费', water: '水费', people: '人',
    fee: '服务费', discount: '优惠', total: '应付总额', paid: '已付款',
    request: '请核对并确认本账单中的各项费用。', confirmed: '您已确认账单，请支付上述金额。',
    methods: { cash: '现金', transfer: '银行转账', card: '银行卡', wallet: '电子钱包', other: '其他' },
  },
  ko: {
    deposit: '보증금', depositUsed: '보증금 차감', damage: '파손 비용', cleaning: '추가 청소비',
    refund: '환불 금액', refunded: '환불 완료',
    footer: 'MeStay 앱으로 작성된 청구서 · mestay.io.vn',
    credit: '이전 기간 잔액 차감', remaining: '잔액', forwarded: '다음 기간 이월', returned: '현금 반환', retained: '차액', waived: '잔액 면제',
    bank: '은행', account: '계좌번호', beneficiary: '예금주',
    title: '월세 청구서', guest: '임차인', room: '호실', period: '임대 기간', issued: '발행일',
    rent: '월세', meter: '전기 계량기 지침', waterMeter: '수도 계량기 지침', electricity: '전기 요금', water: '수도 요금', people: '명',
    fee: '관리비', discount: '할인', total: '총 청구 금액', paid: '납부 완료',
    request: '청구 내역을 검토한 후 확인 회신을 부탁드립니다.', confirmed: '청구 내역을 확인하셨습니다. 위 금액을 납부해 주세요.',
    methods: { cash: '현금', transfer: '계좌 이체', card: '카드', wallet: '전자 지갑', other: '기타' },
  },
};

export function invoiceContent(period: LeasePeriod, language: InvoiceLanguage, account?: PaymentOption['account']) {
  const { invoice, startMeter, endMeter, prices, people, total, paidAt, paymentMethod, opening, extras } = period;
  if (!invoice || total === null || startMeter === null || endMeter === null) throw new Error('Kỳ chưa lập hóa đơn');
  // Thu trước: tiền phòng trên hóa đơn có thể trả cho kỳ sau. null = quyết toán trả phòng, không thu tiền phòng.
  const rentPeriod = period.rentPeriod === undefined ? period : period.rentPeriod;
  const settlement = rentPeriod === null;
  const { credit, collection, depositCharge = 0, depositUsed = 0 } = period;
  const prior = paidAt ? 0 : installmentTotal(period);
  const balance = total - availableCredit(period) - prior;
  const refund = settlement && balance < 0;
  const due = Math.max(0, balance);
  const labels = translations[language];
  const number = new Intl.NumberFormat(language).format;
  const date = (iso: string) => language === 'vi' || language === 'ru'
    ? iso.split('-').reverse().join(language === 'vi' ? '/' : '.') : iso;
  const { startWater = null, endWater = null } = period;
  const { usage, electricity, waterUsage, water, fees } = leaseBill(prices, people, startMeter, endMeter, { startWater, endWater });
  const unit = language === 'en' && people === 1 ? 'person' : labels.people;
  const metered = !opening && !!prices.waterMetered && startWater !== null && endWater !== null;
  const details: [string, string][] = [
    [labels.room, invoice.roomName],
    [labels.guest, invoice.guestName],
    [labels.period, `${date(period.start)} – ${date(lastBillingDay(period.end))}`],
    ...(opening ? [] : [[labels.meter, `${number(startMeter)} → ${number(endMeter)} kWh`] as [string, string]]),
    ...(metered ? [[labels.waterMeter, `${number(startWater)} → ${number(endWater)} m³`] as [string, string]] : []),
  ];
  if (invoice.issuedOn) details.unshift([labels.issued, date(invoice.issuedOn)]);
  if (account && !paidAt && due > 0) {
    details.push([labels.bank, account.bank], [labels.account, account.number], [labels.beneficiary, account.beneficiary]);
  }
  const rentDates = rentPeriod && (rentPeriod.start !== period.start || rentPeriod.end !== period.end)
    ? `${date(rentPeriod.start)} – ${date(lastBillingDay(rentPeriod.end))}` : '';
  const charges: [string, string, string][] = [];
  if (rentPeriod) charges.push([labels.rent, number(prices.rent), rentDates]);
  if (depositCharge) charges.push([labels.deposit, number(depositCharge), '']);
  if (!opening) {
    charges.push(
      [labels.electricity, number(electricity), `${number(usage)} kWh × ${number(prices.electricityRate)}`],
      [labels.water, number(water), metered ? `${number(waterUsage)} m³ × ${number(prices.waterRate)}`
        : prices.waterPerPerson ? `${people} ${unit} × ${number(prices.waterRate)}` : ''],
      [labels.fee, number(prices.serviceFee), ''],
      // Tên khoản phí do chủ nhà đặt, in nguyên văn ở mọi ngôn ngữ.
      ...fees.map((fee): [string, string, string] => [fee.name, number(fee.total),
        fee.per === 'person' ? `${people} ${unit} × ${number(fee.amount)}`
          : fee.per === 'unit' ? `${fee.quantity} × ${number(fee.amount)}` : '']),
    );
  }
  if (rentPeriod) charges.push([labels.discount, number(prices.discount ? -prices.discount : 0), '']);
  if (extras?.damage) charges.push([labels.damage, number(extras.damage), '']);
  if (extras?.cleaning) charges.push([labels.cleaning, number(extras.cleaning), '']);
  if (credit && (total || settlement)) charges.push([labels.credit, number(-(settlement ? credit : Math.min(credit, total))), '']);
  if (depositUsed) charges.push([labels.depositUsed, number(-depositUsed), '']);
  if (prior) charges.push([labels.paid, number(-prior), '']);
  const waived = collection?.waived ?? 0;
  if (waived) charges.push([labels.waived, number(-waived), '']);
  const amount = number(refund ? -balance : due - waived) + ' VND';
  const totalLabel = refund ? paidAt ? labels.refunded : labels.refund : paidAt ? labels.paid : labels.total;
  const notes = paidAt ? [refund ? labels.refunded : labels.paid]
    : !period.confirmedAt ? [labels.request] : due ? [labels.confirmed] : [];
  if (extras?.note) notes.unshift(extras.note);
  if (paidAt && collection) {
    const history = paymentHistory(period);
    const clock = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    for (const receipt of history) {
      const time = new Date(receipt.paidAt);
      const when = history.length > 1 ? ` (${clock.format(time)} ${date(todayIso(undefined, time))})` : '';
      for (const line of receipt.collection?.lines ?? []) {
        notes.push(`${labels.methods[line.method]} ${number(line.amount)} VND${when}`);
      }
    }
    // Mã giao dịch hoàn tiền chỉ dùng nội bộ, không in cho khách.
    if (collection.returned) {
      notes.push(collection.refund
        ? `${labels.methods[collection.refund.method]} ${number(collection.returned)} VND`
        : `${labels.returned} ${number(collection.returned)} VND`);
    }
    if (collection.forwarded) notes.push(`${labels.forwarded} ${number(collection.forwarded)} VND`);
    if (collection.retained) notes.push(`${labels.retained} ${number(collection.retained)} VND`);
  } else if (paidAt && paymentMethod) notes.push(labels.methods[paymentMethod]);
  if (!paidAt && !settlement && credit + prior > total) notes.push(`${labels.remaining} ${number(credit + prior - total)} VND`);
  const note = notes.join(' · ');
  const text = [
    invoice.propertyName, `${labels.title} · ${invoice.number}`,
    ...details.map(([label, value]) => `${label}: ${value}`), '',
    ...charges.map(([label, value, formula]) => `${label}${formula ? ' (' + formula + ')' : ''}: ${value} VND`),
    `${totalLabel}: ${amount}`, '', note, '', labels.footer,
  ].join('\n');
  return { title: labels.title, invoice, details, charges, amount, totalLabel, note, footer: labels.footer, text };
}

/** Logo Home đã giải mã, sẵn để vẽ đồng bộ lên canvas. */
export interface InvoiceLogo {
  image: CanvasImageSource;
  width: number;
  height: number;
}

// Ảnh tải qua API có xác thực thành blob cùng nguồn, nên canvas không bị chặn xuất ảnh.
export async function loadInvoiceLogo(blob: Blob): Promise<InvoiceLogo> {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return { image, width: image.naturalWidth, height: image.naturalHeight };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function invoiceImage(content: ReturnType<typeof invoiceContent>, logo?: InvoiceLogo) {
  const canvas = document.createElement('canvas');
  canvas.width = 1440;
  canvas.height = 5200;
  const context = canvas.getContext('2d')!;
  context.scale(2, 2);
  const ink = '#132943';
  const muted = '#4f6480';
  const accent = '#153b68';
  const rect = (top: number, height: number, color: string, left = 0, width = 720) => {
    context.fillStyle = color;
    context.fillRect(left, top, width, height);
  };
  const write = (value: string, left: number, top: number, size: number, width: number,
    color = ink, weight = 400, align: CanvasTextAlign = 'left') => {
    context.font = `${weight} ${size}px Arial, sans-serif`;
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, left, top, width);
  };
  const wrap = (value: string, size: number, width: number) => {
    context.font = `600 ${size}px Arial, sans-serif`;
    const lines: string[] = [];
    let line = '';
    for (const character of value) {
      if (context.measureText(line + character).width > width) {
        const space = line.lastIndexOf(' ');
        const split = space > line.length / 2 ? space : line.length;
        lines.push(line.slice(0, split));
        line = line.slice(split).trimStart();
      }
      line += character;
    }
    return [...lines, line];
  };
  rect(0, canvas.height / 2, 'white');
  rect(0, 5, accent);
  let titleLeft = 40;
  if (logo?.width && logo.height) {
    // Căn logo theo cả hai dòng tiêu đề, chừa đúng khoảng trống theo tỉ lệ ảnh.
    const scale = Math.min(168 / logo.width, 96 / logo.height);
    const width = logo.width * scale;
    const height = logo.height * scale;
    const y = 76 - height / 2;
    context.save();
    if (context.roundRect) {
      context.beginPath();
      context.roundRect(40, y, width, height, Math.min(width, height) / 6);
      context.clip();
    }
    context.imageSmoothingQuality = 'high';
    context.drawImage(logo.image, 40, y, width, height);
    context.restore();
    titleLeft += width + 24;
  }
  write(content.title, titleLeft, 73, 38, 680 - titleLeft, ink, 700);
  write(content.invoice.number, titleLeft, 108, 20, 680 - titleLeft, muted);
  rect(147, 1, '#d9e2ee', 40, 640);
  let top = 197;
  for (const line of wrap(content.invoice.propertyName, 28, 640)) {
    write(line, 40, top, 28, 640, ink, 700);
    top += 34;
  }
  top += 15;
  for (const [label, value] of content.details) {
    write(label, 40, top, 22, 220, muted);
    for (const line of wrap(value, 23, 404)) {
      write(line, 680, top, 23, 404, ink, 600, 'right');
      top += 32;
    }
    top += 11;
  }
  top += 8;
  for (const [label, value, formula] of content.charges) {
    rect(top, 1, '#d9e2ee', 40, 640);
    top += 41;
    write(label, 40, top, 24, 340);
    write(value, 680, top, 25, 290, ink, 600, 'right');
    if (formula) {
      top += 31;
      write(formula, 40, top, 21, 625, muted);
    }
    top += 21;
  }
  rect(top, 86, accent);
  write(content.totalLabel, 40, top + 54, 26, 275, 'white', 600);
  write(content.amount, 680, top + 54, 33, 355, 'white', 700, 'right');
  top += 135;
  for (const line of wrap(content.note, 22, 640)) {
    write(line, 40, top, 22, 640, muted);
    top += 30;
  }
  top += 6;
  rect(top, 1, '#d9e2ee', 40, 640);
  top += 34;
  write(content.footer, 360, top, 19, 640, muted, 400, 'center');
  top += 6;
  const cropped = document.createElement('canvas');
  cropped.width = canvas.width;
  cropped.height = (top + 15) * 2;
  cropped.getContext('2d')!.drawImage(canvas, 0, 0);
  const url = cropped.toDataURL('image/png');
  // Safari trên iPhone giới hạn tổng bộ nhớ canvas và giải phóng chậm. Đổi ngôn ngữ nhiều lần
  // có thể làm getContext trả null, nên thu canvas về 0 ngay khi đã lấy ảnh.
  for (const item of [canvas, cropped]) {
    item.width = 0;
    item.height = 0;
  }
  return url;
}

// Đổi ảnh sang file đồng bộ: Safari chỉ mở bảng chia sẻ khi gọi ngay trong lần chạm, không chờ toBlob.
export function dataUrlFile(url: string, name: string) {
  const [header, data] = url.split(',');
  const bytes = Uint8Array.from(atob(data!), (character) => character.charCodeAt(0));
  return new File([bytes], name, { type: header!.slice(5, header!.indexOf(';')) });
}

// Trình duyệt nhúng trong Zalo, Facebook, Messenger… thường bỏ qua tải file và lệnh in.
export function isInAppBrowser(userAgent = navigator.userAgent) {
  return /Zalo|FBAN|FBAV|FB_IAB|Instagram|Line\//i.test(userAgent);
}
