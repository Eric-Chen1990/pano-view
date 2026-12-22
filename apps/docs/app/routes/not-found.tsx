import { useLocation } from "react-router";
import { NotFound } from "../site";

export default function Missing() {
  const { pathname } = useLocation();
  return <NotFound language={pathname.startsWith("/zh-cn/") ? "zh-cn" : "en"} />;
}
