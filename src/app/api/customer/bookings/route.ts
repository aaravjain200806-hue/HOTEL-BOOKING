import { requireSession } from "@/server/auth/session";
import { getCustomerReservations } from "@/server/services/customer.service";
import { jsonError, jsonOk } from "@/server/http/response";

export async function GET() {
  try {
    const session = await requireSession();
    const bookings = await getCustomerReservations(session.userId);
    return jsonOk({ bookings });
  } catch (err) {
    return jsonError(err);
  }
}
