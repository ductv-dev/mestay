/** Thông tin hiển thị trên landing page. Sửa ở đây, không sửa rải rác trong component. */
export const site = {
  name: 'MeStay',
  url: 'https://mestay.io.vn',
  title: 'MeStay: Quản lý lịch phòng, chống trùng phòng cho homestay và căn hộ dịch vụ',
  description:
    'Gom booking từ Airbnb, Booking.com, Agoda và khách trực tiếp về một lịch. Chặn trùng phòng, báo cáo doanh thu và công suất theo từng tòa.',
  city: 'Đà Nẵng',
  /** Link vào app; để trống thì ẩn nút "Đăng nhập". */
  appUrl: (import.meta.env.PUBLIC_APP_URL ?? '').trim(),
  contact: {
    email: 'ductvdev@gmail.com',
    /** Số điện thoại hiển thị, ví dụ '0905 123 456'. Để trống thì ẩn. */
    phone: '',
    /** Số Zalo (chỉ chữ số), ví dụ '0905123456'. Để trống thì ẩn. */
    zalo: '',
  },
};
