import Login from "./Login";
import "./login.css";

export const metadata = { title: "ورود به پنل مدیریت | جامان", robots: { index: false, follow: false } };

export default function AdminLoginPage() {
  return <Login />;
}
