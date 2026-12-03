// API /api/session: trả thông tin phiên đăng nhập hiện hành cho giao diện.
// The browser restores its session separately from the rate-limited login routes.
export { GET } from '../auth/session/route';
