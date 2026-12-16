import { authorize } from "react-native-app-auth";
import type { Role } from "../../Shared/stays";

import deployment from "./development.json";
export { deployment };
export async function signIn(role: Role) {
  const clientId = deployment.client;
  if (!clientId || !deployment.issuer.startsWith("https://") || !deployment.api.startsWith("https://"))
    throw Error("تنظیمات ورود نسخه انتشار کامل نیست");
  return authorize({
    clientId,
    issuer: deployment.issuer,
    redirectUrl: "dev.jaman." + role + ":/oauth",
    scopes: deployment.scopes,
    usePKCE: true,
    additionalParameters: { prompt: "login", max_age: "0" },
  });
}
