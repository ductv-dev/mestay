/** Thông tin hiển thị trên landing page. Sửa ở đây, không sửa rải rác trong component. */
export const site = {
  name: 'MeStay',
  url: 'https://mestay.io.vn',
  title: 'MeStay – Phần mềm quản lý homestay, căn hộ dịch vụ và nhà trọ',
  description:
    'Quản lý đặt phòng theo ngày và hợp đồng thuê tháng trên cùng một lịch. Lập hóa đơn điện nước, theo dõi thanh toán và xem doanh thu từng tòa với MeStay.',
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
