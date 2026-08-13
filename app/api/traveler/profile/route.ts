import { fail, ok } from "@/lib/http";
import { ensureDatabase } from "@/lib/bootstrap";
import { storePassengerProfile, type PassengerProfile } from "@/lib/vault";
export async function POST(request: Request) {
  try {
    await ensureDatabase();
    const profile = await request.json() as PassengerProfile;
    if (!profile || profile.synthetic || !profile.givenName || !profile.familyName || !/^\d{4}-\d{2}-\d{2}$/.test(profile.bornOn) || !profile.email || !profile.phoneNumber) throw new Error("passenger_profile_invalid");
    return ok(await storePassengerProfile("traveler_maya", profile));
  } catch (error) { return fail(error); }
}
