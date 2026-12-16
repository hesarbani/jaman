import { portalApi } from "../../../../../Web/server";
const handle = portalApi("host");
export { handle as GET, handle as POST, handle as PUT, handle as DELETE };
